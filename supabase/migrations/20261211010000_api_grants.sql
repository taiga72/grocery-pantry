-- Grocery + Pantry: let signed-in users reach the tables through the Supabase API.
-- New Supabase projects no longer grant table privileges to the API roles automatically,
-- so without this every query fails with "permission denied for table ...".
-- Row-level security (from the first migration) still limits each person to their own household.

grant usage on schema public to authenticated;

grant select, insert, update, delete on
  public.households,
  public.household_members,
  public.categories,
  public.locations,
  public.items,
  public.list_entries,
  public.trips,
  public.receipts,
  public.receipt_lines,
  public.price_history,
  public.barcodes,
  public.meals,
  public.push_subscriptions
to authenticated;

grant execute on function public.is_household_member(uuid) to authenticated;
grant execute on function public.create_household(text, text) to authenticated;
grant execute on function public.join_household(text, text) to authenticated;
grant execute on function public.seed_household_if_empty(uuid) to authenticated;

-- Tables added by later migrations get the same access automatically.
alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;
