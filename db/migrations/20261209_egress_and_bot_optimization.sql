-- =========================================================================
-- MIGRATION: Egress & Database Optimization RPCs (Server-Side Aggregation)
-- Mode: Additive & Idempotent (Safe for Live Production DB — Zero Row Edits)
-- Rollback script: db/migrations/20261209_egress_and_bot_optimization_rollback.sql
-- Run in Supabase SQL Editor (SQL Editor -> New Query)
-- =========================================================================

BEGIN;

-- 1. Count invitation_views per wedding_id (replaces full-table pagination scans)
CREATE OR REPLACE FUNCTION public.get_wedding_view_counts(
    p_wedding_ids uuid[] DEFAULT NULL,
    p_start timestamptz DEFAULT NULL,
    p_end timestamptz DEFAULT NULL
)
RETURNS TABLE(wedding_id uuid, view_count bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT v.wedding_id, COUNT(*)::bigint AS view_count
    FROM public.invitation_views v
    WHERE (p_wedding_ids IS NULL OR v.wedding_id = ANY(p_wedding_ids))
      AND (p_start IS NULL OR v.created_at >= p_start)
      AND (p_end IS NULL OR v.created_at <= p_end)
    GROUP BY v.wedding_id;
$$;

-- 2. Count specific invitation_events per wedding_id (e.g. click_fg_logo)
CREATE OR REPLACE FUNCTION public.get_wedding_event_counts(
    p_wedding_ids uuid[],
    p_event_type text,
    p_start timestamptz DEFAULT NULL,
    p_end timestamptz DEFAULT NULL
)
RETURNS TABLE(wedding_id uuid, event_count bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT e.wedding_id, COUNT(*)::bigint AS event_count
    FROM public.invitation_events e
    WHERE e.wedding_id = ANY(p_wedding_ids)
      AND e.event_type = p_event_type
      AND (p_start IS NULL OR e.created_at >= p_start)
      AND (p_end IS NULL OR e.created_at <= p_end)
    GROUP BY e.wedding_id;
$$;

-- 3. Aggregate tag counts for /api/analytics/activities without downloading all rows
CREATE OR REPLACE FUNCTION public.get_wedding_activity_counts(
    p_wedding_id uuid,
    p_since timestamptz DEFAULT NULL,
    p_event_type text DEFAULT NULL
)
RETURNS TABLE(
    total_count bigint,
    identified_count bigint,
    interaksi_count bigint,
    rsvp_count bigint,
    vendor_count bigint,
    kunjungan_count bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    WITH rsvp_names AS (
        SELECT DISTINCT LOWER(BTRIM(guest_name)) AS gname
        FROM public.rsvps
        WHERE wedding_id = p_wedding_id
          AND guest_name IS NOT NULL
          AND BTRIM(guest_name) <> ''
    ),
    v AS (
        SELECT
            (v.guest_name IS NOT NULL AND v.guest_name <> '') AS is_guest,
            (
                v.guest_name IS NOT NULL
                AND EXISTS (SELECT 1 FROM rsvp_names rn WHERE rn.gname = LOWER(BTRIM(v.guest_name)))
            ) AS has_rsvp
        FROM public.invitation_views v
        WHERE v.wedding_id = p_wedding_id
          AND (p_since IS NULL OR v.created_at >= p_since)
          AND (p_event_type IS NULL OR p_event_type = 'all' OR p_event_type = 'page_view')
    ),
    e AS (
        SELECT
            (e.guest_name IS NOT NULL AND e.guest_name <> '') AS is_guest,
            (e.event_type LIKE 'click_vendor%' OR e.event_type = 'click_fg_logo') AS is_vendor,
            (
                e.guest_name IS NOT NULL
                AND EXISTS (SELECT 1 FROM rsvp_names rn WHERE rn.gname = LOWER(BTRIM(e.guest_name)))
            ) AS has_rsvp
        FROM public.invitation_events e
        WHERE e.wedding_id = p_wedding_id
          AND (p_since IS NULL OR e.created_at >= p_since)
          AND (p_event_type IS NULL OR p_event_type = 'all' OR e.event_type = p_event_type)
    )
    SELECT
        (SELECT COUNT(*) FROM v)::bigint + (SELECT COUNT(*) FROM e)::bigint AS total_count,
        (SELECT COUNT(*) FROM v WHERE is_guest)::bigint + (SELECT COUNT(*) FROM e WHERE is_guest)::bigint AS identified_count,
        (SELECT COUNT(*) FROM e WHERE NOT is_vendor)::bigint AS interaksi_count,
        (SELECT COUNT(*) FROM v WHERE has_rsvp)::bigint + (SELECT COUNT(*) FROM e WHERE has_rsvp)::bigint AS rsvp_count,
        (SELECT COUNT(*) FROM e WHERE is_vendor)::bigint AS vendor_count,
        (SELECT COUNT(*) FROM v)::bigint AS kunjungan_count;
$$;

-- 4. Aggregate device, browser, and interaction breakdown for getSlugReportDetail
CREATE OR REPLACE FUNCTION public.get_wedding_analytics_breakdown(
    p_wedding_id uuid
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT jsonb_build_object(
        'totalViews', (SELECT COUNT(*)::bigint FROM public.invitation_views WHERE wedding_id = p_wedding_id),
        'totalEvents', (SELECT COUNT(*)::bigint FROM public.invitation_events WHERE wedding_id = p_wedding_id),
        'devices', COALESCE(
            (
                SELECT jsonb_object_agg(dt, cnt)
                FROM (
                    SELECT COALESCE(NULLIF(LOWER(BTRIM(device_type)), ''), 'mobile') AS dt, COUNT(*)::bigint AS cnt
                    FROM public.invitation_views
                    WHERE wedding_id = p_wedding_id
                    GROUP BY 1
                ) d
            ),
            '{}'::jsonb
        ),
        'browsers', COALESCE(
            (
                SELECT jsonb_object_agg(br, cnt)
                FROM (
                    SELECT COALESCE(NULLIF(NULLIF(BTRIM(browser), ''), 'Other'), 'Other') AS br, COUNT(*)::bigint AS cnt
                    FROM public.invitation_views
                    WHERE wedding_id = p_wedding_id
                    GROUP BY 1
                ) b
            ),
            '{}'::jsonb
        ),
        'events', COALESCE(
            (
                SELECT jsonb_object_agg(event_type, cnt)
                FROM (
                    SELECT event_type, COUNT(*)::bigint AS cnt
                    FROM public.invitation_events
                    WHERE wedding_id = p_wedding_id
                    GROUP BY 1
                ) ev
            ),
            '{}'::jsonb
        )
    );
$$;

REVOKE ALL ON FUNCTION public.get_wedding_view_counts(uuid[], timestamptz, timestamptz) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.get_wedding_view_counts(uuid[], timestamptz, timestamptz) TO service_role, authenticated;

REVOKE ALL ON FUNCTION public.get_wedding_event_counts(uuid[], text, timestamptz, timestamptz) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.get_wedding_event_counts(uuid[], text, timestamptz, timestamptz) TO service_role, authenticated;

REVOKE ALL ON FUNCTION public.get_wedding_activity_counts(uuid, timestamptz, text) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.get_wedding_activity_counts(uuid, timestamptz, text) TO service_role, authenticated;

REVOKE ALL ON FUNCTION public.get_wedding_analytics_breakdown(uuid) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.get_wedding_analytics_breakdown(uuid) TO service_role, authenticated;

COMMIT;
