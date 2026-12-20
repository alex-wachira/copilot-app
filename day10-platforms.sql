-- Day 10: let cloud sync save trips from the newer gig apps in src/lib/platforms.js
-- (Walmart Spark, Shipt, Gopuff, Amazon Flex, Roadie) and expenses with a shift_id.
-- Works whether `platform` is a platform_enum, plain text, or text with a CHECK rule.
-- Safe to run more than once. Run it in Supabase -> SQL Editor.

do $$
declare
  r   record;
  tbl text;
  all_apps constant text := $q$('uber','lyft','doordash','ubereats','grubhub','instacart','other','spark','shipt','gopuff','amazonflex','roadie')$q$;
begin
  -- 1) If the enum exists, add the new apps to it.
  if exists (select 1 from pg_type where typname = 'platform_enum') then
    alter type public.platform_enum add value if not exists 'spark';
    alter type public.platform_enum add value if not exists 'shipt';
    alter type public.platform_enum add value if not exists 'gopuff';
    alter type public.platform_enum add value if not exists 'amazonflex';
    alter type public.platform_enum add value if not exists 'roadie';
  end if;

  -- 2) cloudSync sends shift_id with every expense.
  if to_regclass('public.expenses') is not null and to_regclass('public.shifts') is not null then
    alter table public.expenses
      add column if not exists shift_id uuid references public.shifts(id) on delete set null;
  end if;

  -- 3) Replace any CHECK rule that whitelists platforms with one that includes the new apps.
  foreach tbl in array array['trips', 'offer_evaluations'] loop
    if to_regclass('public.' || tbl) is not null then
      for r in
        select conname from pg_constraint
        where conrelid = to_regclass('public.' || tbl)
          and contype = 'c'
          and pg_get_constraintdef(oid) ilike '%platform%'
      loop
        execute format('alter table public.%I drop constraint %I', tbl, r.conname);
        execute format('alter table public.%I add constraint %I check (platform in %s) not valid',
                       tbl, tbl || '_platform_check', all_apps);
      end loop;
    end if;
  end loop;
end $$;
