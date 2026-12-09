-- =========================================================================
-- ROLLBACK: Revert Egress & Database Optimization RPCs
-- Run manually in Supabase SQL Editor only if reverting 20261209_egress_and_bot_optimization.sql
-- =========================================================================

BEGIN;

DROP FUNCTION IF EXISTS public.get_wedding_analytics_breakdown(uuid);
DROP FUNCTION IF EXISTS public.get_wedding_activity_counts(uuid, timestamptz, text);
DROP FUNCTION IF EXISTS public.get_wedding_event_counts(uuid[], text, timestamptz, timestamptz);
DROP FUNCTION IF EXISTS public.get_wedding_view_counts(uuid[], timestamptz, timestamptz);

COMMIT;
