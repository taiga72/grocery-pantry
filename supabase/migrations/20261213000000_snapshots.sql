-- Daily snapshots: a copy of each household's data, taken every night at 3 AM (household time),
-- kept for 14 days. Settings › Your data › Back up and restore lists them and can roll back to one.
-- Paste this whole file into Supabase › SQL Editor › New query › Run. Safe to run again.

create table if not exists public.snapshots (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households on delete cascade,
  created_at    timestamptz not null default now(),
  reason        text not null default 'daily',      -- 'daily' or 'before restore'
  summary       jsonb not null default '{}'::jsonb,  -- {items, receipts, meals, categories, list_entries}
  data          jsonb not null                        -- same shape as a backup file
);
create index if not exists snapshots_household_idx on public.snapshots (household_id, created_at desc);

alter table public.snapshots enable row level security;
drop policy if exists "members read snapshots" on public.snapshots;
create policy "members read snapshots" on public.snapshots for select using (public.is_household_member(household_id));
grant select on public.snapshots to authenticated;
grant all on public.snapshots to service_role;

-- Takes one snapshot. The nightly job calls it for every household; the app calls it before a restore.
create or replace function public.take_snapshot(hid uuid, why text default 'daily')
returns void
language plpgsql security definer set search_path = public
as $$
declare
  d jsonb;
  t text;
  tables jsonb := '{}'::jsonb;
  rows jsonb;
begin
  -- From the app, only members of the household may snapshot it (the nightly job has no user).
  if auth.uid() is not null and not public.is_household_member(hid) then
    raise exception 'not a member of this household';
  end if;
  foreach t in array array['categories','locations','items','list_entries','trips','receipts','receipt_lines','price_history','barcodes','meals'] loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from public.%I x where household_id = $1', t) into rows using hid;
    tables := tables || jsonb_build_object(t, rows);
  end loop;
  select jsonb_build_object(
    'app', 'kusina', 'version', 1,
    'exported_at', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'household', jsonb_build_object('name', h.name, 'monthly_budget', h.monthly_budget, 'settings', h.settings),
    'tables', tables
  ) into d from public.households h where h.id = hid;
  if d is null then return; end if;
  insert into public.snapshots (household_id, reason, data, summary) values (
    hid, coalesce(nullif(why, ''), 'daily'), d,
    jsonb_build_object(
      'items', jsonb_array_length(tables->'items'), 'receipts', jsonb_array_length(tables->'receipts'),
      'meals', jsonb_array_length(tables->'meals'), 'categories', jsonb_array_length(tables->'categories'),
      'list_entries', jsonb_array_length(tables->'list_entries'))
  );
  delete from public.snapshots where household_id = hid and created_at < now() - interval '14 days';
end;
$$;
revoke all on function public.take_snapshot(uuid, text) from public, anon;
grant execute on function public.take_snapshot(uuid, text) to authenticated, service_role;

-- Nightly at 19:00 UTC = 3 AM in Manila. Needs pg_cron (already on if Reminders were set up).
create extension if not exists pg_cron with schema pg_catalog;
select cron.unschedule(jobid) from cron.job where jobname = 'kusina-snapshots';
select cron.schedule('kusina-snapshots', '0 19 * * *', $job$ select public.take_snapshot(id) from public.households $job$);

-- A first snapshot right away, so there's one to see today.
select public.take_snapshot(id) from public.households;
