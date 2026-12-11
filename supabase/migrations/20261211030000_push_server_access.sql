-- Kusina: let the notification server (Vercel api/push, using the Supabase secret key) read and write.
-- New Supabase projects don't grant table privileges to service_role automatically either,
-- so without this "Turn on" fails with "permission denied for table app_secrets".
-- The secret key stays in Vercel only; signed-in users still can't read app_secrets or push_sent.

grant usage on schema public to service_role;

grant select, insert, update, delete on all tables in schema public to service_role;

alter default privileges in schema public
  grant select, insert, update, delete on tables to service_role;
