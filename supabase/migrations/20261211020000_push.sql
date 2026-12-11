-- Kusina, Phase 6: phone notifications.
-- Paste all of this into the Supabase SQL editor and press Run. It's safe to run again.
--
-- 1. app_secrets: keys only the server can read (notification keys, the hourly job's password).
-- 2. push_sent: remembers which day each household was notified, so nobody gets two.
-- 3. An hourly job (pg_cron + pg_net) that asks the app to send notifications that are due.

create table if not exists public.app_secrets (
  key   text primary key,
  value text not null
);
alter table public.app_secrets enable row level security;  -- no policies: only the server's secret key can read it
revoke all on public.app_secrets from anon, authenticated;

create table if not exists public.push_sent (
  household_id uuid not null references public.households on delete cascade,
  day          date not null,
  primary key (household_id, day)
);
alter table public.push_sent enable row level security;
revoke all on public.push_sent from anon, authenticated;

-- The hourly job's password, made here so you never have to copy it anywhere.
insert into public.app_secrets (key, value)
values ('cron_secret', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict (key) do nothing;

-- Hourly job. If either line below fails, turn on "pg_cron" and "pg_net" under
-- Database → Extensions in Supabase, then run this file again.
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

select cron.unschedule(jobid) from cron.job where jobname = 'kusina-notify';
select cron.schedule(
  'kusina-notify',
  '0 * * * *',  -- at the top of every hour; each household is notified in the hour it picked
  $job$
  select net.http_post(
    url := 'https://grocery-pantry-rho.vercel.app/api/push',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select value from public.app_secrets where key = 'cron_secret')
    ),
    body := '{"action":"run"}'::jsonb
  );
  $job$
);
