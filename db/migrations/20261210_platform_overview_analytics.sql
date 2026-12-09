-- =========================================================================
-- MIGRATION: Platform-Wide Overview Analytics RPC (Server-Side Aggregation)
-- Mode: Additive & Idempotent (Safe for Live Production DB — Zero Row Edits)
-- Rollback script: db/migrations/20261210_platform_overview_analytics_rollback.sql
-- Run in Supabase SQL Editor (SQL Editor -> New Query)
-- =========================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.get_platform_analytics_overview(
    p_days int DEFAULT 30
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    WITH params AS (
        SELECT
            CASE
                WHEN p_days IS NULL OR p_days <= 0 THEN NULL::timestamptz
                ELSE (
                    DATE_TRUNC('day', NOW() AT TIME ZONE 'Asia/Makassar')
                    - ((LEAST(p_days, 365) - 1) * INTERVAL '1 day')
                ) AT TIME ZONE 'Asia/Makassar'
            END AS since_ts,
            CASE
                WHEN p_days IS NULL OR p_days <= 0 THEN 30
                ELSE LEAST(GREATEST(p_days, 7), 90)
            END AS chart_days,
            (NOW() AT TIME ZONE 'Asia/Makassar')::date AS today_wita
    ),
    active_weddings AS (
        SELECT id, slug
        FROM public.weddings
        WHERE deleted_at IS NULL
    ),
    filtered_views AS (
        SELECT
            v.wedding_id,
            COALESCE(NULLIF(LOWER(BTRIM(v.device_type)), ''), 'mobile') AS device_type,
            COALESCE(NULLIF(NULLIF(BTRIM(v.browser), ''), 'Other'), 'Other') AS browser,
            (v.created_at AT TIME ZONE 'Asia/Makassar')::date AS day_wita
        FROM public.invitation_views v
        INNER JOIN active_weddings aw ON aw.id = v.wedding_id
        CROSS JOIN params p
        WHERE p.since_ts IS NULL OR v.created_at >= p.since_ts
    ),
    filtered_events AS (
        SELECT
            e.wedding_id,
            aw.slug,
            e.event_type,
            (e.event_type LIKE 'click_vendor%' OR e.event_type = 'click_fg_logo') AS is_vendor_lead,
            (e.created_at AT TIME ZONE 'Asia/Makassar')::date AS day_wita
        FROM public.invitation_events e
        INNER JOIN active_weddings aw ON aw.id = e.wedding_id
        CROSS JOIN params p
        WHERE p.since_ts IS NULL OR e.created_at >= p.since_ts
    ),
    filtered_rsvps AS (
        SELECT
            r.wedding_id,
            (r.created_at AT TIME ZONE 'Asia/Makassar')::date AS day_wita
        FROM public.rsvps r
        INNER JOIN active_weddings aw ON aw.id = r.wedding_id
        CROSS JOIN params p
        WHERE p.since_ts IS NULL OR r.created_at >= p.since_ts
    ),
    daily_grid AS (
        SELECT g.day_ts::date AS day_wita
        FROM params p,
        generate_series(
            (p.today_wita - (p.chart_days - 1))::timestamp,
            p.today_wita::timestamp,
            INTERVAL '1 day'
        ) AS g(day_ts)
    ),
    daily_views AS (
        SELECT day_wita, COUNT(*)::bigint AS cnt
        FROM filtered_views
        GROUP BY 1
    ),
    daily_rsvps AS (
        SELECT day_wita, COUNT(*)::bigint AS cnt
        FROM filtered_rsvps
        GROUP BY 1
    ),
    daily_vendor AS (
        SELECT day_wita, COUNT(*)::bigint AS cnt
        FROM filtered_events
        WHERE is_vendor_lead
        GROUP BY 1
    )
    SELECT jsonb_build_object(
        'days', CASE WHEN p_days IS NULL OR p_days <= 0 THEN 0 ELSE LEAST(p_days, 365) END,
        'totalViews', (SELECT COUNT(*)::bigint FROM filtered_views),
        'totalEvents', (SELECT COUNT(*)::bigint FROM filtered_events),
        'totalRsvps', (SELECT COUNT(*)::bigint FROM filtered_rsvps),
        'devices', COALESCE(
            (
                SELECT jsonb_object_agg(dt, cnt)
                FROM (
                    SELECT device_type AS dt, COUNT(*)::bigint AS cnt
                    FROM filtered_views
                    GROUP BY 1
                ) d
            ),
            '{}'::jsonb
        ),
        'browsers', COALESCE(
            (
                SELECT jsonb_agg(jsonb_build_object('browser', b.browser, 'count', b.cnt) ORDER BY b.cnt DESC)
                FROM (
                    SELECT browser, COUNT(*)::bigint AS cnt
                    FROM filtered_views
                    GROUP BY 1
                    ORDER BY cnt DESC
                    LIMIT 8
                ) b
            ),
            '[]'::jsonb
        ),
        'events', COALESCE(
            (
                SELECT jsonb_object_agg(ev.event_type, ev.cnt)
                FROM (
                    SELECT event_type, COUNT(*)::bigint AS cnt
                    FROM filtered_events
                    GROUP BY 1
                ) ev
            ),
            '{}'::jsonb
        ),
        'topVendorSlugs', COALESCE(
            (
                SELECT jsonb_agg(
                    jsonb_build_object(
                        'slug', tv.slug,
                        'vendorClicks', tv.total_clicks,
                        'waClicks', tv.wa_clicks,
                        'igClicks', tv.ig_clicks,
                        'siteClicks', tv.site_clicks,
                        'fgClicks', tv.fg_clicks
                    )
                    ORDER BY tv.total_clicks DESC
                )
                FROM (
                    SELECT
                        slug,
                        COUNT(*)::bigint AS total_clicks,
                        COUNT(*) FILTER (WHERE event_type = 'click_vendor_whatsapp')::bigint AS wa_clicks,
                        COUNT(*) FILTER (WHERE event_type = 'click_vendor_instagram')::bigint AS ig_clicks,
                        COUNT(*) FILTER (WHERE event_type = 'click_vendor_site')::bigint AS site_clicks,
                        COUNT(*) FILTER (WHERE event_type = 'click_fg_logo')::bigint AS fg_clicks
                    FROM filtered_events
                    WHERE is_vendor_lead
                    GROUP BY slug
                    ORDER BY total_clicks DESC
                    LIMIT 8
                ) tv
            ),
            '[]'::jsonb
        ),
        'dailySeries', COALESCE(
            (
                SELECT jsonb_agg(
                    jsonb_build_object(
                        'date', TO_CHAR(dg.day_wita, 'YYYY-MM-DD'),
                        'views', COALESCE(dv.cnt, 0)::bigint,
                        'rsvps', COALESCE(dr.cnt, 0)::bigint,
                        'vendorLeads', COALESCE(dvnd.cnt, 0)::bigint
                    )
                    ORDER BY dg.day_wita ASC
                )
                FROM daily_grid dg
                LEFT JOIN daily_views dv ON dv.day_wita = dg.day_wita
                LEFT JOIN daily_rsvps dr ON dr.day_wita = dg.day_wita
                LEFT JOIN daily_vendor dvnd ON dvnd.day_wita = dg.day_wita
            ),
            '[]'::jsonb
        )
    );
$$;

REVOKE ALL ON FUNCTION public.get_platform_analytics_overview(int) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.get_platform_analytics_overview(int) TO service_role, authenticated;

COMMIT;
