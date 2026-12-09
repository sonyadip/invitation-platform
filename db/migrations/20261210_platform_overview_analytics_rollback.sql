-- Rollback for db/migrations/20261210_platform_overview_analytics.sql
BEGIN;

DROP FUNCTION IF EXISTS public.get_platform_analytics_overview(int);

COMMIT;
