-- Day 9b: daily limit counter for the trip-screenshot scanner
-- Safe to run more than once.

alter table public.ai_usage add column if not exists scans integer not null default 0;

create or replace function public.bump_scan_usage(p_user uuid, p_day date)
returns integer language sql security definer set search_path = '' as $$
  insert into public.ai_usage (user_id, day, count, scans) values (p_user, p_day, 0, 1)
  on conflict (user_id, day) do update set scans = public.ai_usage.scans + 1
  returning scans;
$$;
-- Only the server (the trip-scan robot) may call it
revoke execute on function public.bump_scan_usage(uuid, date) from public, anon, authenticated;

select exists (select 1 from pg_proc where proname = 'bump_scan_usage') as scan_counter_ready;
