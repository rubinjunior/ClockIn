-- QR device login: a signed-in phone approves a short-lived request shown on another device.
-- Only the server (service role) reads or writes this table; browsers never touch it directly.
create table if not exists public.device_login_requests (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  poll_secret_hash text not null,
  match_code text not null check (match_code ~ '^[0-9]{6}$'),
  status text not null default 'pending' check (status in ('pending', 'approved', 'consumed', 'rejected')),
  user_id uuid references auth.users (id) on delete cascade,
  requester_agent text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '2 minutes',
  approved_at timestamptz,
  consumed_at timestamptz
);

create index if not exists device_login_requests_expires_idx on public.device_login_requests (expires_at);

alter table public.device_login_requests enable row level security;
-- No policies on purpose: anon/authenticated roles get no access at all.
revoke all on public.device_login_requests from anon, authenticated;
grant select, insert, update, delete on public.device_login_requests to service_role;
