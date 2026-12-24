-- =====================================================================
-- Module 4: keep readiness check answers in the account, not only in one browser.
-- Run ONCE in the Supabase SQL Editor. It only adds a table; nothing existing is changed.
-- The app also works before this is run: answers then stay in the browser, as before.
--
-- One row per check, so past checks are kept (for a progress graph later).
-- The score is not stored: it is computed from the answers and the current evidence.
-- =====================================================================

begin;

create table if not exists public.readiness_checks (
  check_id    uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.users (user_id) on delete cascade,
  role        varchar(80) not null,
  ratings     jsonb not null,
  assessed_at timestamptz not null default now(),
  unique (user_id, assessed_at)
);

-- Only Laravel (postgres role, table owner) uses this table; keep the public API keys out.
alter table public.readiness_checks enable row level security;

commit;
