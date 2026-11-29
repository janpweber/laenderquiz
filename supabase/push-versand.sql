-- Länderquiz: Push-Versand jede Minute anstoßen und alte Neuigkeiten aufräumen.
-- Erst ausführen, wenn die Edge Function „benachrichtigen“ veröffentlicht ist (siehe README).
-- Lässt sich gefahrlos mehrfach ausführen.

create extension if not exists pg_cron;
create extension if not exists pg_net;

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
