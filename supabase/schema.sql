-- Länderquiz: Online-Bestenliste
-- Einmal im Supabase-Dashboard ausführen: SQL Editor → New query → einfügen → Run.
-- Das Skript lässt sich gefahrlos mehrfach ausführen.

-- Sperrwörter für Namen und Titel. Stehen in einer Tabelle statt im Code:
-- - quelle 'kern': kleine Grundliste (auch in src/name.ts), geprüft als Teilwort („Superfuck“)
-- - quelle 'ldnoobw-de' / 'ldnoobw-en': offene Liste von github.com/LDNOOBW (CC BY 4.0),
--   monatlich per GitHub-Action ergänzt, geprüft nur als ganzes Wort („Analena“ bleibt erlaubt)
-- Ein Wort nicht mehr sperren: im Table Editor aktiv = false setzen (nicht löschen,
-- sonst trägt der nächste Abgleich es wieder ein).
create table if not exists public.sperrwoerter (
  wort text primary key check (wort ~ '^[a-z]{2,40}$'),
  ganzes_wort boolean not null default true,
  aktiv boolean not null default true,
  quelle text not null default 'manuell',
  created_at timestamptz not null default now()
);

insert into public.sperrwoerter (wort, ganzes_wort, quelle)
select wort, false, 'kern'
from unnest(array[
  'arschloch', 'wichser', 'hurensohn', 'fotze', 'schlampe', 'missgeburt', 'spast',
  'hitler', 'heilhitler', 'siegheil', 'judensau', 'kanake', 'neger', 'nigger', 'nigga',
  'schwuchtel', 'fick', 'fuck', 'cunt', 'bitch', 'whore', 'faggot', 'retard',
  'penis', 'vagina', 'pimmel', 'muschi', 'titten', 'porn'
]) as wort
on conflict (wort) do nothing;

alter table public.sperrwoerter enable row level security;
drop policy if exists "sperrwoerter lesen" on public.sperrwoerter;
create policy "sperrwoerter lesen" on public.sperrwoerter for select to anon, authenticated using (true);
revoke insert, update, delete, truncate on public.sperrwoerter from anon, authenticated;
grant select on public.sperrwoerter to anon, authenticated;
-- Für den monatlichen Abgleich (GitHub-Action mit geheimem Schlüssel)
grant select, insert on public.sperrwoerter to service_role;

-- Name vereinheitlichen: Kleinbuchstaben, Umlaute, Ersatzzeichen (N4zi, $hit);
-- alles andere wird zu Leerzeichen, damit ganze Wörter erkennbar bleiben
create or replace function public.name_normalisiert(n text)
returns text
language sql
immutable
as $$
  select btrim(regexp_replace(
    translate(
      replace(replace(replace(replace(lower(n), 'ä', 'ae'), 'ö', 'oe'), 'ü', 'ue'), 'ß', 'ss'),
      '0134578@$!|', 'oieastbasii'
    ),
    '[^a-z]+', ' ', 'g'
  ));
$$;

-- true, wenn der Name kein gesperrtes Wort enthält
create or replace function public.bestenliste_name_ok(n text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  with norm as (select public.name_normalisiert(n) as s),
  teile as (select regexp_split_to_table((select s from norm), ' ') as teil)
  select not exists (
    select 1
    from public.sperrwoerter w, norm
    where w.aktiv
      and (
        (not w.ganzes_wort and position(w.wort in replace(norm.s, ' ', '')) > 0)
        or (w.ganzes_wort and (w.wort = replace(norm.s, ' ', '') or w.wort in (select teil from teile)))
      )
  );
$$;

create table if not exists public.bestenliste (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  name text not null,
  richtige smallint not null,
  zeit_ms integer not null
);

-- Ranglisten: Welt mit 10 Ländern, jeder Kontinent mit 5 (Modus „Normal“).
-- Erweitert auch eine ältere Tabelle ohne diese Spalte.
alter table public.bestenliste add column if not exists modus text not null default 'Welt';

alter table public.bestenliste drop constraint if exists name_laenge;
alter table public.bestenliste drop constraint if exists name_erlaubt;
alter table public.bestenliste drop constraint if exists modus_erlaubt;
alter table public.bestenliste drop constraint if exists richtige_bereich;
alter table public.bestenliste drop constraint if exists zeit_bereich;

alter table public.bestenliste
  -- Name getrimmt, 1 bis 20 Zeichen, nicht gesperrt
  add constraint name_laenge check (name = btrim(name) and char_length(name) between 1 and 20),
  add constraint name_erlaubt check (public.bestenliste_name_ok(name)),
  add constraint modus_erlaubt check (modus in ('Welt', 'Afrika', 'Asien', 'Europa', 'Nordamerika', 'Südamerika', 'Ozeanien')),
  -- höchstens so viele richtige wie Fragen
  add constraint richtige_bereich check (richtige between 0 and (case modus when 'Welt' then 10 else 5 end)),
  -- mindestens 0,3 s je Frage, höchstens 30 Minuten
  add constraint zeit_bereich check (
    zeit_ms between 300 * (case modus when 'Welt' then 10 else 5 end) and 1800000
  );

drop index if exists public.bestenliste_rang;
create index if not exists bestenliste_modus_rang on public.bestenliste (modus, richtige desc, zeit_ms asc, created_at asc);

-- Row Level Security: öffentlich nur lesen und eintragen.
-- Ändern und Löschen geht nur im Dashboard (Table Editor).
alter table public.bestenliste enable row level security;

drop policy if exists "bestenliste lesen" on public.bestenliste;
create policy "bestenliste lesen" on public.bestenliste
  for select to anon, authenticated using (true);

drop policy if exists "bestenliste eintragen" on public.bestenliste;
create policy "bestenliste eintragen" on public.bestenliste
  for insert to anon, authenticated with check (true);

-- Zusätzlich die Rechte selbst entziehen, falls später jemand eine Policy ergänzt
revoke update, delete, truncate on public.bestenliste from anon, authenticated;
grant select, insert on public.bestenliste to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Challenges per Link (ab Dezember 2026)
-- ---------------------------------------------------------------------------

create table if not exists public.challenges (
  id text primary key,
  created_at timestamptz not null default now(),
  titel text not null,
  ersteller text not null,
  region text not null,
  laender smallint not null,
  tempo smallint not null,
  versuche smallint not null,
  -- gleiche Länder für alle: je Versuch die Fragen [{"c": "DEU", "o": ["DEU", "AUT", "CHE", "POL"]}, …], sonst null
  fragen jsonb
);

alter table public.challenges drop constraint if exists challenge_id;
alter table public.challenges drop constraint if exists challenge_titel;
alter table public.challenges drop constraint if exists challenge_ersteller;
alter table public.challenges drop constraint if exists challenge_werte;
alter table public.challenges drop constraint if exists challenge_fragen;

alter table public.challenges
  add constraint challenge_id check (id ~ '^[a-z0-9]{8}$'),
  add constraint challenge_titel check (
    titel = btrim(titel) and char_length(titel) between 1 and 40 and public.bestenliste_name_ok(titel)
  ),
  add constraint challenge_ersteller check (
    ersteller = btrim(ersteller) and char_length(ersteller) between 1 and 20 and public.bestenliste_name_ok(ersteller)
  ),
  add constraint challenge_werte check (
    region in ('Welt', 'Afrika', 'Asien', 'Europa', 'Nordamerika', 'Südamerika', 'Ozeanien')
    and laender in (5, 10, 20)
    and tempo in (0, 2, 3, 5)
    and versuche in (1, 3, 5)
  ),
  -- höchstens etwa 20 KB, und genau so viele Versuche wie eingestellt
  add constraint challenge_fragen check (
    fragen is null
    or (jsonb_typeof(fragen) = 'array' and jsonb_array_length(fragen) = versuche and pg_column_size(fragen) <= 20000)
  );

create table if not exists public.challenge_ergebnisse (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  challenge_id text not null references public.challenges (id) on delete cascade,
  -- zufällige Kennung des Geräts, damit pro Person der beste Versuch zählt
  spieler uuid not null,
  name text not null,
  versuch smallint not null,
  richtige smallint not null,
  zeit_ms integer not null,
  unique (challenge_id, spieler, versuch)
);

alter table public.challenge_ergebnisse drop constraint if exists ergebnis_name;
alter table public.challenge_ergebnisse drop constraint if exists ergebnis_werte;
alter table public.challenge_ergebnisse
  add constraint ergebnis_name check (
    name = btrim(name) and char_length(name) between 1 and 20 and public.bestenliste_name_ok(name)
  ),
  add constraint ergebnis_werte check (versuch between 1 and 5 and richtige between 0 and 20 and zeit_ms between 0 and 1800000);

-- Werte passend zur Challenge prüfen: Versuch, richtige und Mindestzeit (0,3 s je Land)
create or replace function public.challenge_ergebnis_pruefen()
returns trigger
language plpgsql
as $$
declare
  c public.challenges%rowtype;
begin
  select * into c from public.challenges where id = new.challenge_id;
  if new.versuch > c.versuche then
    raise exception 'Versuch % gibt es in dieser Challenge nicht', new.versuch using errcode = '23514';
  end if;
  if new.richtige > c.laender then
    raise exception 'Mehr richtige als Länder' using errcode = '23514';
  end if;
  if new.zeit_ms < 300 * c.laender then
    raise exception 'Zu schnell' using errcode = '23514';
  end if;
  if c.tempo > 0 and new.zeit_ms > c.tempo * 1000 * c.laender + 1000 then
    raise exception 'Länger als das Zeitlimit erlaubt' using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists challenge_ergebnis_pruefen on public.challenge_ergebnisse;
create trigger challenge_ergebnis_pruefen
  before insert on public.challenge_ergebnisse
  for each row execute function public.challenge_ergebnis_pruefen();

create index if not exists challenge_ergebnisse_challenge on public.challenge_ergebnisse (challenge_id);

-- Öffentlich nur lesen und anlegen; Löschen nur im Dashboard
alter table public.challenges enable row level security;
alter table public.challenge_ergebnisse enable row level security;

drop policy if exists "challenges lesen" on public.challenges;
create policy "challenges lesen" on public.challenges for select to anon, authenticated using (true);
drop policy if exists "challenges anlegen" on public.challenges;
create policy "challenges anlegen" on public.challenges for insert to anon, authenticated with check (true);

drop policy if exists "ergebnisse lesen" on public.challenge_ergebnisse;
create policy "ergebnisse lesen" on public.challenge_ergebnisse for select to anon, authenticated using (true);
drop policy if exists "ergebnisse eintragen" on public.challenge_ergebnisse;
create policy "ergebnisse eintragen" on public.challenge_ergebnisse for insert to anon, authenticated with check (true);

revoke update, delete, truncate on public.challenges, public.challenge_ergebnisse from anon, authenticated;
grant select, insert on public.challenges, public.challenge_ergebnisse to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Benachrichtigungen (ab Dezember 2026)
-- ---------------------------------------------------------------------------
-- Die Datenbank schreibt bei jedem neuen Ergebnis selbst „Neuigkeiten“ für die
-- Betroffenen (Glocke in der App). Die Supabase-Funktion „benachrichtigen“
-- verschickt sie zusätzlich als Push, siehe supabase/push-versand.sql.
-- Empfänger ist immer die zufällige Geräte-Kennung (spieler), es gibt keine Anmeldung.

-- Wer hat die Challenge erstellt bzw. den Bestenlisten-Eintrag gemacht (Geräte-Kennung).
-- Ältere Zeilen haben keine Kennung und lösen für diese Person nichts aus.
alter table public.challenges add column if not exists ersteller_spieler uuid;
alter table public.bestenliste add column if not exists spieler uuid;

create table if not exists public.neuigkeiten (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  spieler uuid not null,
  -- mitspieler | verbessert (eigene Challenge), ueberholt (mitgespielte Challenge), verdraengt (Bestenliste)
  art text not null,
  challenge_id text references public.challenges (id) on delete cascade,
  modus text,
  titel text not null,
  text text not null,
  gesendet boolean not null default false
);
create index if not exists neuigkeiten_spieler on public.neuigkeiten (spieler, created_at desc);
create index if not exists neuigkeiten_offen on public.neuigkeiten (created_at) where not gesendet;

-- Push-Abos: ein Eintrag pro Browser bzw. installierter App
create table if not exists public.push_abos (
  endpoint text primary key check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  spieler uuid not null,
  p256dh text not null check (char_length(p256dh) <= 200),
  auth text not null check (char_length(auth) <= 100),
  created_at timestamptz not null default now(),
  -- für die Zusammenfassung: höchstens eine Push-Nachricht pro Stunde und Gerät
  zuletzt_gesendet timestamptz
);
create index if not exists push_abos_spieler on public.push_abos (spieler);

-- Beide Tabellen nur über die Funktionen unten erreichbar
alter table public.neuigkeiten enable row level security;
alter table public.push_abos enable row level security;
revoke all on public.neuigkeiten, public.push_abos from anon, authenticated;
grant select, insert, update, delete on public.neuigkeiten, public.push_abos to service_role;

-- Neues Challenge-Ergebnis: Ersteller und Überholte benachrichtigen.
-- Gezählt wird pro Person der beste Versuch (wie in der Rangliste der App).
create or replace function public.neuigkeiten_challenge()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.challenges%rowtype;
  alt_richtige smallint;
  alt_zeit integer;
  alt_created timestamptz;
  alt_id bigint;
  hatte_alt boolean;
  neu_platz bigint;
  ueberholte uuid[];
begin
  select * into c from public.challenges where id = new.challenge_id;

  -- bisher bester Versuch dieser Person (ohne den neuen)
  select e.richtige, e.zeit_ms, e.created_at, e.id into alt_richtige, alt_zeit, alt_created, alt_id
  from public.challenge_ergebnisse e
  where e.challenge_id = new.challenge_id and e.spieler = new.spieler and e.id <> new.id
  order by e.richtige desc, e.zeit_ms asc, e.created_at asc, e.id asc
  limit 1;
  hatte_alt := found;

  -- Kein neuer Bestwert: an der Rangliste ändert sich nichts
  if hatte_alt and not (new.richtige > alt_richtige or (new.richtige = alt_richtige and new.zeit_ms < alt_zeit)) then
    return null;
  end if;

  with rang as (
    select b.spieler, b.richtige, b.zeit_ms, b.created_at, b.id,
      row_number() over (order by b.richtige desc, b.zeit_ms asc, b.created_at asc, b.id asc) as platz
    from (
      select distinct on (e.spieler) e.spieler, e.richtige, e.zeit_ms, e.created_at, e.id
      from public.challenge_ergebnisse e
      where e.challenge_id = new.challenge_id
      order by e.spieler, e.richtige desc, e.zeit_ms asc, e.created_at asc, e.id asc
    ) b
  ),
  -- Überholt: lag bisher vor der Person (oder sie war noch nicht dabei) und liegt jetzt dahinter
  betroffen as (
    select r.spieler, r.platz
    from rang r
    where r.spieler <> new.spieler
      and (-r.richtige, r.zeit_ms, r.created_at, r.id) > (-new.richtige, new.zeit_ms, new.created_at, new.id)
      and (not hatte_alt or (-r.richtige, r.zeit_ms, r.created_at, r.id) < (-alt_richtige, alt_zeit, alt_created, alt_id))
  ),
  eingetragen as (
    insert into public.neuigkeiten (spieler, art, challenge_id, titel, text)
    select b.spieler, 'ueberholt', c.id, c.titel, format('%s hat dich überholt. Du bist jetzt Platz %s.', new.name, b.platz)
    from betroffen b
    returning spieler
  )
  select coalesce(array_agg(eingetragen.spieler), '{}'), (select r.platz from rang r where r.spieler = new.spieler)
  into ueberholte, neu_platz
  from eingetragen;

  -- Ersteller: jeder neue oder verbesserte Eintrag (außer der eigene, und nicht doppelt, wenn schon überholt)
  if c.ersteller_spieler is not null and c.ersteller_spieler <> new.spieler and not (c.ersteller_spieler = any (ueberholte)) then
    insert into public.neuigkeiten (spieler, art, challenge_id, titel, text)
    values (
      c.ersteller_spieler,
      case when hatte_alt then 'verbessert' else 'mitspieler' end,
      c.id,
      c.titel,
      case when hatte_alt
        then format('%s hat sich verbessert: %s von %s, jetzt Platz %s.', new.name, new.richtige, c.laender, neu_platz)
        else format('%s ist neu dabei: %s von %s, Platz %s.', new.name, new.richtige, c.laender, neu_platz)
      end
    );
  end if;
  return null;
end;
$$;

drop trigger if exists neuigkeiten_challenge on public.challenge_ergebnisse;
create trigger neuigkeiten_challenge
  after insert on public.challenge_ergebnisse
  for each row execute function public.neuigkeiten_challenge();

-- Neuer Bestenlisten-Eintrag: alle benachrichtigen, deren Eintrag in den sichtbaren Top 20
-- dadurch einen Platz verliert (pro Person nur der beste betroffene Eintrag)
create or replace function public.neuigkeiten_bestenliste()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.neuigkeiten (spieler, art, modus, titel, text)
  select r.spieler, 'verdraengt', new.modus, 'Bestenliste ' || new.modus,
    case when r.platz > 20
      then format('%s hat dich aus den Top 20 verdrängt.', new.name)
      else format('%s hat dich verdrängt. Du bist jetzt Platz %s.', new.name, r.platz)
    end
  from (
    select distinct on (x.spieler) x.spieler, x.platz
    from (
      select b.spieler, b.id, row_number() over (order by b.richtige desc, b.zeit_ms asc, b.created_at asc, b.id asc) as platz
      from public.bestenliste b
      where b.modus = new.modus
    ) x
    where x.spieler is not null
    order by x.spieler, x.platz
  ) r
  where r.spieler is distinct from new.spieler
    -- liegt jetzt hinter dem neuen Eintrag und war vorher in den Top 20
    and r.platz > (
      select count(*) from public.bestenliste b
      where b.modus = new.modus
        and (-b.richtige, b.zeit_ms, b.created_at, b.id) <= (-new.richtige, new.zeit_ms, new.created_at, new.id)
    )
    and r.platz - 1 <= 20;
  return null;
end;
$$;

drop trigger if exists neuigkeiten_bestenliste on public.bestenliste;
create trigger neuigkeiten_bestenliste
  after insert on public.bestenliste
  for each row execute function public.neuigkeiten_bestenliste();

-- Neuigkeiten eines Geräts für die Glocke (letzte 30 Tage)
create or replace function public.meine_neuigkeiten(p_spieler uuid)
returns table (id bigint, created_at timestamptz, art text, challenge_id text, modus text, titel text, text text)
language sql
stable
security definer
set search_path = public
as $$
  select n.id, n.created_at, n.art, n.challenge_id, n.modus, n.titel, n.text
  from public.neuigkeiten n
  where n.spieler = p_spieler and n.created_at > now() - interval '30 days'
  order by n.created_at desc, n.id desc
  limit 50;
$$;

-- Ältere eigene Challenges (vor dieser Version erstellt) nachträglich dem Gerät zuordnen
create or replace function public.challenge_ersteller_merken(p_id text, p_spieler uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.challenges set ersteller_spieler = p_spieler where id = p_id and ersteller_spieler is null;
$$;

create or replace function public.push_abo_speichern(p_spieler uuid, p_endpoint text, p_p256dh text, p_auth text)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.push_abos (endpoint, spieler, p256dh, auth)
  values (p_endpoint, p_spieler, p_p256dh, p_auth)
  on conflict (endpoint) do update set spieler = excluded.spieler, p256dh = excluded.p256dh, auth = excluded.auth;
$$;

create or replace function public.push_abo_loeschen(p_endpoint text)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.push_abos where endpoint = p_endpoint;
$$;

revoke all on function public.neuigkeiten_challenge(), public.neuigkeiten_bestenliste() from public, anon, authenticated;
grant execute on function public.meine_neuigkeiten(uuid), public.challenge_ersteller_merken(text, uuid),
  public.push_abo_speichern(uuid, text, text, text), public.push_abo_loeschen(text) to anon, authenticated;
