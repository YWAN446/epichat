-- The Stop button (manual testing, 2026-12-15). On Vercel the function that writes a reply is not told when the
-- page stops listening, so stopping is a request the page makes and the running reply looks for: one row per
-- reply the participant asked to stop. The reply's function reads it about every second and a half.
-- Apply after 0011 in the SQL editor; safe to run twice. Until it is run the Stop button answers that the reply
-- could not be stopped, and nothing else is affected.

create table if not exists turn_stops (
  turn_id uuid primary key,
  user_id uuid not null,
  at timestamptz not null default now()
);

alter table turn_stops enable row level security;

do $$
declare
  browser_role text;
begin
  foreach browser_role in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = browser_role) then
      execute format('revoke all on turn_stops from %I', browser_role);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant select, insert, update, delete on turn_stops to service_role;
  end if;
end $$;
