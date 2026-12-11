-- Rollback for db/migrations/20261211_platform_overview_range_rpc.sql
BEGIN;

DROP FUNCTION IF EXISTS public.get_platform_analytics_overview_range(date, date);

COMMIT;
