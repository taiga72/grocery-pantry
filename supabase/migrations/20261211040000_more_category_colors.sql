-- Kusina: more colours for categories (pink, teal, yellow, lime, brown).
-- Before this, only five colours existed, so a sixth category came out grey.
alter table public.categories drop constraint if exists categories_color_check;
alter table public.categories add constraint categories_color_check
  check (color in ('red', 'green', 'orange', 'blue', 'purple', 'neutral', 'pink', 'teal', 'yellow', 'lime', 'brown'));
