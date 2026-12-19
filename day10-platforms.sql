-- Day 10: allow trips from the newer gig apps added in src/lib/platforms.js
-- (Walmart Spark, Shipt, Gopuff, Amazon Flex, Roadie).
-- Without this, Postgres rejects those trips ("invalid input value for enum
-- platform_enum") and the shift they belong to never reaches the cloud.
-- Safe to run more than once. Run it in Supabase → SQL Editor.

alter type public.platform_enum add value if not exists 'spark';
alter type public.platform_enum add value if not exists 'shipt';
alter type public.platform_enum add value if not exists 'gopuff';
alter type public.platform_enum add value if not exists 'amazonflex';
alter type public.platform_enum add value if not exists 'roadie';

select enum_range(null::public.platform_enum) as platforms_allowed;
