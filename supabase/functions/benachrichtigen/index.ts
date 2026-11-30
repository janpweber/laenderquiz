// Supabase Edge Function „benachrichtigen“: verschickt offene Neuigkeiten als Web-Push.
// Wird jede Minute von pg_cron aufgerufen (supabase/push-versand.sql). Ohne JWT-Prüfung
// veröffentlichen: Ein Aufruf arbeitet nur die Warteschlange ab, mehr kann er nicht.
//
// Der private VAPID-Schlüssel kommt aus dem Supabase Vault (Name laenderquiz_vapid_private_key,
// gelesen über public.vapid_privat()) oder, falls gesetzt, aus dem Secret VAPID_PRIVATE_KEY.
// SUPABASE_URL und SUPABASE_SERVICE_ROLE_KEY stellt Supabase selbst bereit.
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';
import webpush from 'npm:web-push@3.6.7';
import { buendeln, darfSenden, type Neuigkeit } from './buendeln.ts';

const APP = 'https://janpweber.github.io/laenderquiz/';

// öffentlich, steht auch in src/push.ts
const VAPID_PUBLIC_KEY = 'BLz7qk7wMUvkA2Ds_huguZ21FwqRw5PedwB6vC1XOQDCD9m8f03_ODpJ9aJbPQShvd05Lj0CuzqS8liTwAm8WnQ';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const privat = Deno.env.get('VAPID_PRIVATE_KEY') ?? ((await db.rpc('vapid_privat')).data as string | null);
if (privat) webpush.setVapidDetails(APP, Deno.env.get('VAPID_PUBLIC_KEY') ?? VAPID_PUBLIC_KEY, privat);

interface Abo {
  endpoint: string;
  spieler: string;
  p256dh: string;
  auth: string;
  zuletzt_gesendet: string | null;
}

Deno.serve(async () => {
  if (!privat) return new Response('VAPID-Schlüssel fehlt (Vault: laenderquiz_vapid_private_key)', { status: 500 });
  const { data: offen, error } = await db
    .from('neuigkeiten')
    .select('id, created_at, spieler, art, challenge_id, modus, titel, text')
    .eq('gesendet', false)
    .order('created_at')
    .limit(1000);
  if (error) return new Response(error.message, { status: 500 });
  if (!offen?.length) return new Response('nichts zu tun');

  const proSpieler = new Map<string, Neuigkeit[]>();
  for (const n of offen as Neuigkeit[]) proSpieler.set(n.spieler, [...(proSpieler.get(n.spieler) ?? []), n]);

  const { data: abos } = await db.from('push_abos').select('*').in('spieler', [...proSpieler.keys()]);
  const abosProSpieler = new Map<string, Abo[]>();
  for (const a of (abos ?? []) as Abo[]) abosProSpieler.set(a.spieler, [...(abosProSpieler.get(a.spieler) ?? []), a]);

  const jetzt = Date.now();
  const erledigt: number[] = [];
  let gesendet = 0;
  for (const [spieler, liste] of proSpieler) {
    const geraete = abosProSpieler.get(spieler) ?? [];
    // Ohne Push-Abo bleibt es bei der Glocke in der App
    if (geraete.length === 0) {
      erledigt.push(...liste.map((n) => n.id));
      continue;
    }
    // Innerhalb der Stunde nach der letzten Nachricht sammeln
    if (!geraete.every((a) => darfSenden(a.zuletzt_gesendet, jetzt))) continue;
    const payload = JSON.stringify(buendeln(liste));
    for (const a of geraete) {
      try {
        await webpush.sendNotification({ endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } }, payload, {
          TTL: 24 * 60 * 60,
        });
        gesendet++;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        // Abo abgelaufen oder abbestellt
        if (status === 404 || status === 410) await db.from('push_abos').delete().eq('endpoint', a.endpoint);
        else console.error('Push fehlgeschlagen', status, (e as Error).message);
      }
    }
    await db
      .from('push_abos')
      .update({ zuletzt_gesendet: new Date(jetzt).toISOString() })
      .in('endpoint', geraete.map((a) => a.endpoint));
    erledigt.push(...liste.map((n) => n.id));
  }
  if (erledigt.length) await db.from('neuigkeiten').update({ gesendet: true }).in('id', erledigt);
  return new Response(`${gesendet} Nachrichten verschickt`);
});
