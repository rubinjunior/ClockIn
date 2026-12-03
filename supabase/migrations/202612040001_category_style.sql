-- Personal look for work categories: one of eight palette colors and a short icon (emoji).
alter table public.work_categories
  add column if not exists color smallint check (color between 1 and 8),
  add column if not exists icon text check (icon is null or char_length(icon) between 1 and 8);
