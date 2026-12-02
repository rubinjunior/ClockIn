-- Read paths used by the dashboard, monthly report and settings.
-- All leading columns are user_id so the indexes remain aligned with RLS access.
create index if not exists work_schedule_versions_user_effective_idx
  on public.work_schedule_versions(user_id, effective_from desc, effective_to);

create index if not exists employment_terms_user_effective_idx
  on public.employment_terms(user_id, effective_from desc, effective_to);

create index if not exists leave_balance_adjustments_user_effective_idx
  on public.leave_balance_adjustments(user_id, effective_date desc);

create index if not exists leave_entries_user_status_dates_idx
  on public.leave_entries(user_id, status, start_date, end_date);

create index if not exists reminder_settings_user_enabled_idx
  on public.reminder_settings(user_id, enabled)
  where enabled;
