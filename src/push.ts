// Web-Push: Abo im Browser anlegen und in Supabase speichern. Verschickt wird von der
// Supabase-Funktion „benachrichtigen“. Auf dem iPhone geht Push nur in der installierten App.
import { SUPABASE_URL, request, type Fetch } from './leaderboard';

export const VAPID_PUBLIC_KEY =
  import.meta.env.VITE_VAPID_PUBLIC_KEY ?? 'BLz7qk7wMUvkA2Ds_huguZ21FwqRw5PedwB6vC1XOQDCD9m8f03_ODpJ9aJbPQShvd05Lj0CuzqS8liTwAm8WnQ';

const RPC = `${SUPABASE_URL}/rest/v1/rpc`;

/**
 * - on: Abo besteht
 * - off: möglich, aber noch nicht eingeschaltet
 * - ios-install: iPhone/iPad im Browser, erst als App installieren
 * - denied: im Browser blockiert
 * - unsupported: geht hier gar nicht
 */
export type PushState = 'on' | 'off' | 'ios-install' | 'denied' | 'unsupported';

export interface PushEnv {
  userAgent: string;
  maxTouchPoints: number;
  standalone: boolean;
  hasPush: boolean;
  permission: NotificationPermission | undefined;
}

export function isAppleMobile(env: Pick<PushEnv, 'userAgent' | 'maxTouchPoints'>): boolean {
  // iPadOS meldet sich als Mac, hat aber einen Touchscreen
  return /iPhone|iPad|iPod/.test(env.userAgent) || (/Macintosh/.test(env.userAgent) && env.maxTouchPoints > 1);
}

/** Zustand ohne bestehendes Abo (das prüft pushState zusätzlich). */
export function basicPushState(env: PushEnv): PushState {
  if (isAppleMobile(env) && !env.standalone) return 'ios-install';
  if (!env.hasPush) return 'unsupported';
  if (env.permission === 'denied') return 'denied';
  return 'off';
}

function currentEnv(): PushEnv {
  return {
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
    standalone: matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true,
    hasPush: 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window,
    permission: 'Notification' in window ? Notification.permission : undefined,
  };
}

async function registration(): Promise<ServiceWorkerRegistration | undefined> {
  if (!('serviceWorker' in navigator)) return undefined;
  // Der Service Worker kommt vom Installieren-Thema (vite-plugin-pwa); im Dev-Server gibt es keinen
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? navigator.serviceWorker.ready : undefined;
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await registration();
  return (await reg?.pushManager.getSubscription()) ?? null;
}

export async function pushState(): Promise<PushState> {
  const basic = basicPushState(currentEnv());
  if (basic !== 'off') return basic;
  try {
    if (!(await registration())) return 'unsupported';
    return (await currentSubscription()) && Notification.permission === 'granted' ? 'on' : 'off';
  } catch {
    return 'unsupported';
  }
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export async function saveSubscription(spieler: string, sub: PushSubscription, fetchFn: Fetch = fetch): Promise<void> {
  const json = sub.toJSON();
  await request(fetchFn, `${RPC}/push_abo_speichern`, {
    method: 'POST',
    body: JSON.stringify({ p_spieler: spieler, p_endpoint: sub.endpoint, p_p256dh: json.keys?.p256dh, p_auth: json.keys?.auth }),
  });
}

/** Fragt nach der Erlaubnis (muss durch Antippen ausgelöst werden) und speichert das Abo. */
export async function enablePush(spieler: string): Promise<PushState> {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off';
  const reg = await registration();
  if (!reg) return 'unsupported';
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) }));
  await saveSubscription(spieler, sub);
  return 'on';
}

export async function disablePush(fetchFn: Fetch = fetch): Promise<void> {
  const sub = await currentSubscription();
  if (!sub) return;
  await request(fetchFn, `${RPC}/push_abo_loeschen`, { method: 'POST', body: JSON.stringify({ p_endpoint: sub.endpoint }) }).catch(
    () => undefined,
  );
  await sub.unsubscribe();
}

/** Beim Start: bestehendes Abo erneut speichern (Endpunkte können sich ändern). */
export async function refreshPush(spieler: string): Promise<void> {
  try {
    if (currentEnv().permission !== 'granted') return;
    const sub = await currentSubscription();
    if (sub) await saveSubscription(spieler, sub);
  } catch {
    // nächstes Mal
  }
}
