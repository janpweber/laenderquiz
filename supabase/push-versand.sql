-- Länderquiz: Push-Versand jede Minute anstoßen und alte Neuigkeiten aufräumen.
-- Erst ausführen, wenn die Edge Function „benachrichtigen“ veröffentlicht ist (siehe README).
-- Lässt sich gefahrlos mehrfach ausführen.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Privater VAPID-Schlüssel liegt im Vault (einmalig anlegen, nicht ins Repository!):
--   select vault.create_secret('<privater Schlüssel>', 'laenderquiz_vapid_private_key');
-- Die Funktion liest ihn mit dem Service-Role-Schlüssel über diese Funktion.
create or replace function public.vapid_privat()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'laenderquiz_vapid_private_key' limit 1;
$$;
revoke all on function public.vapid_privat() from public, anon, authenticated;
grant execute on function public.vapid_privat() to service_role;

select cron.unschedule(jobname) from cron.job where jobname in ('laenderquiz-push', 'laenderquiz-aufraeumen');

select cron.schedule(
  'laenderquiz-push',
  '* * * * *',
  $$
  select net.http_post(
    url := 'https://zjquilqylgrizozzxvsz.supabase.co/functions/v1/benachrichtigen',
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := '{}'::jsonb
  )
  -- nur aufrufen, wenn wirklich etwas wartet
  where exists (select 1 from public.neuigkeiten where not gesendet);
  $$
);

select cron.schedule(
  'laenderquiz-aufraeumen',
  '30 3 * * *',
  $$ delete from public.neuigkeiten where created_at < now() - interval '30 days' $$
);
