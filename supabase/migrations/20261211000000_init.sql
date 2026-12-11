-- Grocery + Pantry: initial schema (Phase 1)
-- Run once in the Supabase SQL editor (or with `supabase db push`).
-- Every table is scoped to a household; row-level security lets only members read or write it.

-- ---------------------------------------------------------------------------
-- Households and members
-- ---------------------------------------------------------------------------
create table public.households (
  id              uuid primary key default gen_random_uuid(),
  name            text not null default 'Our household',
  invite_code     text not null unique
                  default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6)),
  monthly_budget  numeric(12,2) not null default 10000,
  currency        text not null default 'PHP',
  timezone        text not null default 'Asia/Manila',
  settings        jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now()
);

create table public.household_members (
  household_id  uuid not null references public.households on delete cascade,
  user_id       uuid not null references auth.users on delete cascade,
  display_name  text not null,
  joined_at     timestamptz not null default now(),
  primary key (household_id, user_id)
);
create index household_members_user_idx on public.household_members (user_id);

create or replace function public.is_household_member(hid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.household_members
    where household_id = hid and user_id = auth.uid()
  );
$$;

-- ---------------------------------------------------------------------------
-- Editable lookups: categories and pantry locations
-- ---------------------------------------------------------------------------
create table public.categories (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households on delete cascade,
  name          text not null,
  short_name    text,
  kind          text not null default 'food' check (kind in ('food', 'household')),
  color         text not null default 'neutral'
                check (color in ('red', 'green', 'orange', 'blue', 'purple', 'neutral')),
  sort          int not null default 0,
  archived      boolean not null default false,
  unique (household_id, name)
);

create table public.locations (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households on delete cascade,
  name          text not null,
  kind          text not null default 'food' check (kind in ('food', 'household')),
  sort          int not null default 0,
  archived      boolean not null default false,
  unique (household_id, name)
);

-- ---------------------------------------------------------------------------
-- Items: everything we buy or keep (catalog + pantry stock in one row)
-- ---------------------------------------------------------------------------
create table public.items (
  id                  uuid primary key default gen_random_uuid(),
  household_id        uuid not null references public.households on delete cascade,
  name                text not null,
  category_id         uuid references public.categories on delete set null,
  location_id         uuid references public.locations on delete set null,
  section             text,                       -- e.g. Cleaning, Bathroom, Crisper
  -- buying defaults
  default_qty         numeric(10,3),
  unit                text,                       -- kg, g, dozen, pcs, bundles ...
  qty_note            text,                       -- "Alternate weeks", "₱440 bag, monthly"
  est_price           numeric(12,2),              -- planned price for default_qty
  repeat_list         text check (repeat_list in ('weekly', 'biweekly')),
  -- pantry stock
  track_stock         boolean not null default false,
  stock_qty           numeric(10,3),
  stock_unit          text,
  stock_note          text,                       -- "about ¼ bottle"
  min_qty             numeric(10,3),              -- alert when below
  notify_low          boolean not null default false,
  auto_add_when_low   boolean not null default false,
  best_before         date,
  remind_days_before  int,
  -- prices
  last_price          numeric(12,2),
  last_bought_at      timestamptz,
  barcode             text,
  archived            boolean not null default false,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index items_household_idx on public.items (household_id);
create index items_barcode_idx on public.items (household_id, barcode) where barcode is not null;

-- ---------------------------------------------------------------------------
-- Shopping lists: Weekly and Every 2 weeks
-- ---------------------------------------------------------------------------
create table public.list_entries (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households on delete cascade,
  list          text not null check (list in ('weekly', 'biweekly')),
  item_id       uuid references public.items on delete set null,
  name          text not null,
  category_id   uuid references public.categories on delete set null,
  qty           numeric(10,3),
  unit          text,
  qty_note      text,
  est_price     numeric(12,2),
  checked_at    timestamptz,
  checked_by    uuid references auth.users on delete set null,
  sort          int not null default 0,
  created_by    uuid references auth.users on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index list_entries_household_idx on public.list_entries (household_id, list);

create table public.trips (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households on delete cascade,
  list          text check (list in ('weekly', 'biweekly')),
  store         text,
  started_at    timestamptz not null default now(),
  completed_at  timestamptz,
  total         numeric(12,2)
);

-- ---------------------------------------------------------------------------
-- Receipts, price history and barcodes (used from Phase 4)
-- ---------------------------------------------------------------------------
create table public.receipts (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households on delete cascade,
  trip_id       uuid references public.trips on delete set null,
  store         text,
  branch        text,
  purchased_on  date,
  total         numeric(12,2),
  image_path    text,
  raw           jsonb,
  created_by    uuid references auth.users on delete set null,
  created_at    timestamptz not null default now()
);

create table public.receipt_lines (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references public.households on delete cascade,
  receipt_id     uuid not null references public.receipts on delete cascade,
  position       int not null default 0,
  raw_text       text,
  name           text,
  qty            numeric(10,3),
  unit_price     numeric(12,2),
  weight_kg      numeric(10,3),
  line_total     numeric(12,2),
  tag            text,                -- Snack, Processed meat, Household ...
  category_id    uuid references public.categories on delete set null,
  item_id        uuid references public.items on delete set null,
  list_entry_id  uuid references public.list_entries on delete set null
);

create table public.price_history (
  id               uuid primary key default gen_random_uuid(),
  household_id     uuid not null references public.households on delete cascade,
  item_id          uuid not null references public.items on delete cascade,
  price            numeric(12,2) not null,
  per_unit         text,             -- kg, dozen, pc ...
  store            text,
  observed_on      date not null default current_date,
  source           text not null default 'receipt' check (source in ('receipt', 'manual', 'price_tag')),
  receipt_line_id  uuid references public.receipt_lines on delete set null
);
create index price_history_item_idx on public.price_history (item_id, observed_on desc);

create table public.barcodes (
  household_id  uuid not null references public.households on delete cascade,
  code          text not null,
  name          text not null,
  item_id       uuid references public.items on delete set null,
  primary key (household_id, code)
);

-- ---------------------------------------------------------------------------
-- Meals and push subscriptions (used from Phases 5 and 6)
-- ---------------------------------------------------------------------------
create table public.meals (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households on delete cascade,
  date          date not null,
  title         text not null,
  notes         text,
  servings      int,
  ingredients   jsonb not null default '[]'::jsonb,   -- [{name, item_id}]
  status        text not null default 'planned' check (status in ('planned', 'done', 'skipped')),
  created_at    timestamptz not null default now()
);
create index meals_household_date_idx on public.meals (household_id, date);

create table public.push_subscriptions (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households on delete cascade,
  user_id       uuid not null references auth.users on delete cascade,
  endpoint      text not null unique,
  p256dh        text not null,
  auth          text not null,
  user_agent    text,
  created_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- updated_at
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

create trigger items_touch before update on public.items
  for each row execute function public.touch_updated_at();
create trigger list_entries_touch before update on public.list_entries
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------
alter table public.households enable row level security;
alter table public.household_members enable row level security;

create policy "members read household" on public.households
  for select using (public.is_household_member(id));
create policy "members update household" on public.households
  for update using (public.is_household_member(id)) with check (public.is_household_member(id));

create policy "members read members" on public.household_members
  for select using (public.is_household_member(household_id));
create policy "member updates own row" on public.household_members
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

do $$
declare t text;
begin
  foreach t in array array[
    'categories', 'locations', 'items', 'list_entries', 'trips', 'receipts',
    'receipt_lines', 'price_history', 'barcodes', 'meals'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "household members" on public.%I for all
         using (public.is_household_member(household_id))
         with check (public.is_household_member(household_id))', t);
  end loop;
end $$;

alter table public.push_subscriptions enable row level security;
create policy "own subscriptions" on public.push_subscriptions
  for all using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.is_household_member(household_id));

-- ---------------------------------------------------------------------------
-- Seed data: starter lists, categories, locations and household items.
-- Only adds lists/items when the household has none, so re-running is safe.
-- ---------------------------------------------------------------------------
create or replace function public.seed_household_if_empty(p_household uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_household_member(p_household) then
    raise exception 'not a member of this household';
  end if;

  insert into categories (household_id, name, short_name, kind, color, sort) values
    (p_household, 'Protein',    'Protein',   'food',      'red',     1),
    (p_household, 'Vegetables', 'Veg',       'food',      'green',   2),
    (p_household, 'Fruit',      'Fruit',     'food',      'orange',  3),
    (p_household, 'Staples',    'Staples',   'food',      'blue',    4),
    (p_household, 'Household',  'Household', 'household', 'neutral', 5)
  on conflict (household_id, name) do nothing;

  insert into locations (household_id, name, kind, sort) values
    (p_household, 'Fridge',    'food',      1),
    (p_household, 'Freezer',   'food',      2),
    (p_household, 'Cupboard',  'food',      3),
    (p_household, 'Counter',   'food',      4),
    (p_household, 'Household', 'household', 5)
  on conflict (household_id, name) do nothing;

  if exists (select 1 from items where household_id = p_household)
     or exists (select 1 from list_entries where household_id = p_household) then
    return;
  end if;

  with seed (list, sort, cat, loc, name, qty, unit, qty_note, price) as (
    values
      -- Weekly (~₱2,095)
      ('weekly',    1, 'Protein',    'Freezer',  'Chicken breast fillet',           1::numeric,   'kg',      null,                 320::numeric),
      ('weekly',    2, 'Protein',    'Freezer',  'Chicken thighs or leg quarters',  1,            'kg',      null,                 240),
      ('weekly',    3, 'Protein',    'Freezer',  'Fish or lean ground pork',        null,         null,      'Alternate weeks',    180),
      ('weekly',    4, 'Protein',    'Fridge',   'Eggs',                            2.5,          'dozen',   null,                 325),
      ('weekly',    5, 'Protein',    'Fridge',   'Tofu',                            2,            'blocks',  null,                  60),
      ('weekly',    6, 'Vegetables', 'Fridge',   'Cabbage',                         1,            'head',    null,                  80),
      ('weekly',    7, 'Vegetables', 'Fridge',   'Broccoli',                        500,          'g',       null,                 100),
      ('weekly',    8, 'Vegetables', 'Fridge',   'Pechay or bok choy',              2,            'bundles', null,                  60),
      ('weekly',    9, 'Vegetables', 'Fridge',   'Kangkong',                        2,            'bundles', null,                  40),
      ('weekly',   10, 'Vegetables', 'Counter',  'Tomatoes',                        500,          'g',       null,                  80),
      ('weekly',   11, 'Vegetables', 'Fridge',   'Carrots',                         500,          'g',       null,                 130),
      ('weekly',   12, 'Vegetables', 'Fridge',   'Sitaw or Baguio beans',           250,          'g',       null,                  50),
      ('weekly',   13, 'Vegetables', 'Fridge',   'Bell pepper',                     2,            'pcs',     null,                  60),
      ('weekly',   14, 'Vegetables', 'Fridge',   'Cucumber',                        2,            'pcs',     null,                  40),
      ('weekly',   15, 'Vegetables', 'Fridge',   'Calamansi',                       250,          'g',       null,                  40),
      ('weekly',   16, 'Fruit',      'Counter',  'Bananas (lakatan)',               1,            'kg',      null,                 190),
      ('weekly',   17, 'Fruit',      'Counter',  'Seasonal fruit',                  1,            'kg',      'About 1 kg',         100),
      -- Every 2 weeks (~₱1,130)
      ('biweekly',  1, 'Vegetables', 'Counter',  'Onions',                          1,            'kg',      null,                 160),
      ('biweekly',  2, 'Vegetables', 'Counter',  'Garlic',                          250,          'g',       null,                  60),
      ('biweekly',  3, 'Vegetables', 'Counter',  'Potatoes or kamote',              1,            'kg',      null,                 100),
      ('biweekly',  4, 'Vegetables', 'Fridge',   'Ginger',                          100,          'g',       null,                  20),
      ('biweekly',  5, 'Staples',    'Cupboard', 'Jasmine rice',                    null,         null,      '₱440 bag, monthly',  220),
      ('biweekly',  6, 'Protein',    'Fridge',   'Plain Greek yogurt',              500,          'g',       null,                 180),
      ('biweekly',  7, 'Protein',    'Cupboard', 'Canned tuna in water',            3,            'cans',    null,                 120),
      ('biweekly',  8, 'Staples',    'Cupboard', 'Popcorn kernels',                 250,          'g',       null,                  50),
      ('biweekly',  9, 'Staples',    'Freezer',  'Frozen veggie dumplings',         1,            'pack',    null,                 220)
  ),
  new_items as (
    insert into items (household_id, name, category_id, location_id, default_qty, unit,
                       qty_note, est_price, repeat_list)
    select p_household, s.name, c.id, l.id, s.qty, s.unit, s.qty_note, s.price, s.list
    from seed s
    join categories c on c.household_id = p_household and c.name = s.cat
    left join locations l on l.household_id = p_household and l.name = s.loc
    returning id, name, category_id, default_qty, unit, qty_note, est_price, repeat_list
  )
  insert into list_entries (household_id, list, item_id, name, category_id, qty, unit,
                            qty_note, est_price, sort)
  select p_household, i.repeat_list, i.id, i.name, i.category_id, i.default_qty, i.unit,
         i.qty_note, i.est_price, s.sort
  from new_items i
  join seed s on s.name = i.name;

  -- Household supplies (~₱600/month): tracked in the Household pantry tab, not on a list yet.
  insert into items (household_id, name, category_id, location_id, section, track_stock)
  select p_household, h.name, c.id, l.id, h.section, true
  from (values
    ('Dishwashing liquid', 'Cleaning', 1),
    ('Laundry detergent',  'Cleaning', 2),
    ('Trash bags',         'Cleaning', 3),
    ('Sponges',            'Cleaning', 4),
    ('Toilet paper',       'Bathroom', 5),
    ('Bath soap',          'Bathroom', 6),
    ('Shampoo',            'Bathroom', 7),
    ('Toothpaste',         'Bathroom', 8)
  ) as h (name, section, sort)
  join categories c on c.household_id = p_household and c.name = 'Household'
  join locations  l on l.household_id = p_household and l.name = 'Household'
  order by h.sort;

  update households
     set settings = settings || jsonb_build_object('household_monthly_estimate', 600)
   where id = p_household and not (settings ? 'household_monthly_estimate');
end $$;

-- ---------------------------------------------------------------------------
-- Create / join a household (called from the app after sign-in)
-- ---------------------------------------------------------------------------
create or replace function public.create_household(p_name text, p_display_name text)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare hid uuid;
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  insert into households (name) values (coalesce(nullif(trim(p_name), ''), 'Our household'))
    returning id into hid;
  insert into household_members (household_id, user_id, display_name)
    values (hid, auth.uid(), coalesce(nullif(trim(p_display_name), ''), 'Me'));
  perform public.seed_household_if_empty(hid);
  return hid;
end $$;

create or replace function public.join_household(p_code text, p_display_name text)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare hid uuid;
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  select id into hid from households where invite_code = upper(trim(p_code));
  if hid is null then raise exception 'No household with that code'; end if;
  insert into household_members (household_id, user_id, display_name)
    values (hid, auth.uid(), coalesce(nullif(trim(p_display_name), ''), 'Me'))
    on conflict (household_id, user_id) do update set display_name = excluded.display_name;
  return hid;
end $$;

revoke all on function public.create_household(text, text) from public, anon;
revoke all on function public.join_household(text, text) from public, anon;
revoke all on function public.seed_household_if_empty(uuid) from public, anon;
grant execute on function public.create_household(text, text) to authenticated;
grant execute on function public.join_household(text, text) to authenticated;
grant execute on function public.seed_household_if_empty(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Realtime: both phones see list and pantry changes live
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      public.list_entries, public.items, public.categories, public.locations, public.meals;
  end if;
end $$;
