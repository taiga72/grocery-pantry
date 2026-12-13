-- Recipes saved from a link or a photo live in Your dishes without being on the calendar.
-- They are meals with status 'saved' (date = the day they were saved); Meals, Home and
-- reminders skip them.
alter table public.meals drop constraint if exists meals_status_check;
alter table public.meals add constraint meals_status_check
  check (status in ('planned', 'done', 'skipped', 'saved'));
