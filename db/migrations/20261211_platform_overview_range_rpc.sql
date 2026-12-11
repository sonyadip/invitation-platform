-- =========================================================================
-- MIGRATION: Cross-Category Platform Overview Analytics RPC (Custom Range)
-- Mode: Additive & Idempotent (Keeps 20261210 get_platform_analytics_overview intact)
-- Rollback script: db/migrations/20261211_platform_overview_range_rollback.sql
-- Run in Supabase SQL Editor (SQL Editor -> New Query)
-- =========================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.get_platform_analytics_overview_range(
    p_start_date date DEFAULT NULL,
    p_end_date date DEFAULT NULL
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    WITH base_dates AS (
        SELECT
            (NOW() AT TIME ZONE 'Asia/Makassar')::date AS today_wita,
            CASE
                WHEN p_start_date IS NOT NULL AND p_end_date IS NOT NULL THEN LEAST(p_start_date, p_end_date)
                WHEN p_start_date IS NOT NULL THEN p_start_date
                ELSE NULL::date
            END AS norm_start,
            CASE
                WHEN p_start_date IS NOT NULL AND p_end_date IS NOT NULL THEN GREATEST(p_start_date, p_end_date)
                WHEN p_end_date IS NOT NULL THEN p_end_date
                ELSE NULL::date
            END AS norm_end
    ),
    params AS (
        SELECT
            today_wita,
            norm_start,
            norm_end,
            CASE
                WHEN norm_start IS NULL THEN NULL::timestamptz
                ELSE (norm_start::timestamp AT TIME ZONE 'Asia/Makassar')
            END AS since_ts,
            CASE
                WHEN norm_end IS NULL THEN NULL::timestamptz
                ELSE ((norm_end + 1)::timestamp AT TIME ZONE 'Asia/Makassar')
            END AS until_ts,
            CASE
                WHEN norm_start IS NOT NULL AND norm_end IS NOT NULL THEN
                    GREATEST(norm_start, norm_end - 89)
                WHEN norm_start IS NOT NULL THEN
                    GREATEST(norm_start, today_wita - 89)
                WHEN norm_end IS NOT NULL THEN
                    norm_end - 29
                ELSE
                    today_wita - 29
            END AS chart_start,
            COALESCE(norm_end, today_wita) AS chart_end,
            (norm_start IS NOT NULL AND norm_end IS NOT NULL AND norm_start = norm_end) AS is_hourly,
            CASE
                WHEN norm_end = today_wita THEN EXTRACT(HOUR FROM (NOW() AT TIME ZONE 'Asia/Makassar'))::int
                ELSE 23
            END AS max_hour_wita
        FROM base_dates
    ),
    active_weddings AS (
        SELECT
            id,
            slug,
            status,
            groom_name,
            bride_name,
            groom_full_name,
            LOWER(COALESCE(NULLIF(BTRIM(template), ''), 'noir')) AS template_key,
            purchase_price,
            acquisition_channel,
            created_at
        FROM public.weddings
        WHERE deleted_at IS NULL
    ),
    filtered_views AS (
        SELECT
            v.wedding_id,
            COALESCE(NULLIF(LOWER(BTRIM(v.device_type)), ''), 'mobile') AS device_type,
            COALESCE(NULLIF(NULLIF(BTRIM(v.browser), ''), 'Other'), 'Other') AS browser,
            (v.created_at AT TIME ZONE 'Asia/Makassar')::date AS day_wita,
            EXTRACT(HOUR FROM (v.created_at AT TIME ZONE 'Asia/Makassar'))::int AS hour_wita
        FROM public.invitation_views v
        INNER JOIN active_weddings aw ON aw.id = v.wedding_id
        CROSS JOIN params p
        WHERE (p.since_ts IS NULL OR v.created_at >= p.since_ts)
          AND (p.until_ts IS NULL OR v.created_at < p.until_ts)
    ),
    filtered_events AS (
        SELECT
            e.wedding_id,
            aw.slug,
            e.event_type,
            (e.event_type LIKE 'click_vendor%' OR e.event_type = 'click_fg_logo') AS is_vendor_lead,
            (e.created_at AT TIME ZONE 'Asia/Makassar')::date AS day_wita,
            EXTRACT(HOUR FROM (e.created_at AT TIME ZONE 'Asia/Makassar'))::int AS hour_wita
        FROM public.invitation_events e
        INNER JOIN active_weddings aw ON aw.id = e.wedding_id
        CROSS JOIN params p
        WHERE (p.since_ts IS NULL OR e.created_at >= p.since_ts)
          AND (p.until_ts IS NULL OR e.created_at < p.until_ts)
    ),
    filtered_rsvps AS (
        SELECT
            r.wedding_id,
            r.attendance_status,
            COALESCE(r.guest_count, 0) AS guest_count,
            NULLIF(BTRIM(r.message), '') AS message_trimmed,
            (r.created_at AT TIME ZONE 'Asia/Makassar')::date AS day_wita,
            EXTRACT(HOUR FROM (r.created_at AT TIME ZONE 'Asia/Makassar'))::int AS hour_wita
        FROM public.rsvps r
        INNER JOIN active_weddings aw ON aw.id = r.wedding_id
        CROSS JOIN params p
        WHERE (p.since_ts IS NULL OR r.created_at >= p.since_ts)
          AND (p.until_ts IS NULL OR r.created_at < p.until_ts)
    ),
    wedding_views_agg AS (
        SELECT wedding_id, COUNT(*)::bigint AS cnt
        FROM filtered_views
        GROUP BY wedding_id
    ),
    wedding_rsvps_agg AS (
        SELECT
            wedding_id,
            COUNT(*)::bigint AS rsvps,
            COUNT(*) FILTER (WHERE attendance_status = 'attending')::bigint AS attending,
            COUNT(*) FILTER (WHERE attendance_status = 'declined')::bigint AS declined,
            COUNT(*) FILTER (WHERE attendance_status = 'tentative')::bigint AS tentative,
            COALESCE(SUM(guest_count), 0)::bigint AS guests,
            COUNT(*) FILTER (WHERE message_trimmed IS NOT NULL)::bigint AS wishes
        FROM filtered_rsvps
        GROUP BY wedding_id
    ),
    daily_grid AS (
        SELECT g.day_ts::date AS day_wita
        FROM params p,
        generate_series(p.chart_start::timestamp, p.chart_end::timestamp, INTERVAL '1 day') AS g(day_ts)
    ),
    daily_views AS (
        SELECT day_wita, COUNT(*)::bigint AS cnt FROM filtered_views GROUP BY 1
    ),
    daily_rsvps AS (
        SELECT day_wita, COUNT(*)::bigint AS cnt FROM filtered_rsvps GROUP BY 1
    ),
    daily_vendor AS (
        SELECT day_wita, COUNT(*)::bigint AS cnt FROM filtered_events WHERE is_vendor_lead GROUP BY 1
    ),
    hour_grid AS (
        SELECT g.hr AS hour_wita
        FROM params p,
        generate_series(0, GREATEST(0, LEAST(23, p.max_hour_wita)), 1) AS g(hr)
        WHERE p.is_hourly
    ),
    hourly_views AS (
        SELECT hour_wita, COUNT(*)::bigint AS cnt FROM filtered_views GROUP BY 1
    ),
    hourly_rsvps AS (
        SELECT hour_wita, COUNT(*)::bigint AS cnt FROM filtered_rsvps GROUP BY 1
    ),
    hourly_vendor AS (
        SELECT hour_wita, COUNT(*)::bigint AS cnt FROM filtered_events WHERE is_vendor_lead GROUP BY 1
    )
    SELECT jsonb_build_object(
        'startDate', (SELECT TO_CHAR(norm_start, 'YYYY-MM-DD') FROM params),
        'endDate', (SELECT TO_CHAR(norm_end, 'YYYY-MM-DD') FROM params),
        'seriesGranularity', (SELECT CASE WHEN is_hourly THEN 'hour' ELSE 'day' END FROM params),
        'chartTruncated', (
            SELECT CASE
                WHEN norm_start IS NOT NULL AND norm_end IS NOT NULL AND (norm_end - norm_start + 1) > 90 THEN true
                ELSE false
            END
            FROM params
        ),
        'totalViews', (SELECT COUNT(*)::bigint FROM filtered_views),
        'totalEvents', (SELECT COUNT(*)::bigint FROM filtered_events),
        'totalRsvps', (SELECT COUNT(*)::bigint FROM filtered_rsvps),
        'devices', COALESCE(
            (
                SELECT jsonb_object_agg(dt, cnt)
                FROM (SELECT device_type AS dt, COUNT(*)::bigint AS cnt FROM filtered_views GROUP BY 1) d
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
                FROM (SELECT event_type, COUNT(*)::bigint AS cnt FROM filtered_events GROUP BY 1) ev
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
        'dailySeries', CASE
            WHEN (SELECT is_hourly FROM params) THEN COALESCE(
                (
                    SELECT jsonb_agg(
                        jsonb_build_object(
                            'date', TO_CHAR((SELECT norm_start FROM params), 'YYYY-MM-DD') || 'T' || LPAD(hg.hour_wita::text, 2, '0'),
                            'label', LPAD(hg.hour_wita::text, 2, '0') || ':00',
                            'views', COALESCE(hv.cnt, 0)::bigint,
                            'rsvps', COALESCE(hr.cnt, 0)::bigint,
                            'vendorLeads', COALESCE(hvnd.cnt, 0)::bigint
                        )
                        ORDER BY hg.hour_wita ASC
                    )
                    FROM hour_grid hg
                    LEFT JOIN hourly_views hv ON hv.hour_wita = hg.hour_wita
                    LEFT JOIN hourly_rsvps hr ON hr.hour_wita = hg.hour_wita
                    LEFT JOIN hourly_vendor hvnd ON hvnd.hour_wita = hg.hour_wita
                ),
                '[]'::jsonb
            )
            ELSE COALESCE(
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
        END,
        'rsvpSummary', (
            SELECT jsonb_build_object(
                'totalRsvps', COUNT(*)::bigint,
                'attending', COUNT(*) FILTER (WHERE attendance_status = 'attending')::bigint,
                'declined', COUNT(*) FILTER (WHERE attendance_status = 'declined')::bigint,
                'tentative', COUNT(*) FILTER (WHERE attendance_status = 'tentative')::bigint,
                'totalGuests', COALESCE(SUM(guest_count), 0)::bigint,
                'wishesCount', COUNT(*) FILTER (WHERE message_trimmed IS NOT NULL)::bigint
            )
            FROM filtered_rsvps
        ),
        'templateRows', COALESCE(
            (
                SELECT jsonb_agg(
                    jsonb_build_object(
                        'template', t.template_key,
                        'totalSlugs', t.total_slugs,
                        'publishedCount', t.published_count,
                        'newOrders', t.new_orders,
                        'activeInPeriodCount', t.active_in_period,
                        'revenue', t.period_revenue,
                        'views', t.period_views,
                        'rsvps', t.period_rsvps,
                        'attending', t.period_attending,
                        'guests', t.period_guests,
                        'wishes', t.period_wishes
                    )
                    ORDER BY t.period_views DESC, t.new_orders DESC, t.total_slugs DESC
                )
                FROM (
                    SELECT
                        aw.template_key,
                        COUNT(*)::bigint AS total_slugs,
                        COUNT(*) FILTER (WHERE aw.status = 'published')::bigint AS published_count,
                        COUNT(*) FILTER (
                            WHERE (p.since_ts IS NULL OR aw.created_at >= p.since_ts)
                              AND (p.until_ts IS NULL OR aw.created_at < p.until_ts)
                        )::bigint AS new_orders,
                        COUNT(*) FILTER (WHERE COALESCE(wva.cnt, 0) > 0 OR COALESCE(wra.rsvps, 0) > 0)::bigint AS active_in_period,
                        COALESCE(SUM(COALESCE(aw.purchase_price, 0)) FILTER (
                            WHERE (p.since_ts IS NULL OR aw.created_at >= p.since_ts)
                              AND (p.until_ts IS NULL OR aw.created_at < p.until_ts)
                        ), 0)::numeric AS period_revenue,
                        COALESCE(SUM(COALESCE(wva.cnt, 0)), 0)::bigint AS period_views,
                        COALESCE(SUM(COALESCE(wra.rsvps, 0)), 0)::bigint AS period_rsvps,
                        COALESCE(SUM(COALESCE(wra.attending, 0)), 0)::bigint AS period_attending,
                        COALESCE(SUM(COALESCE(wra.guests, 0)), 0)::bigint AS period_guests,
                        COALESCE(SUM(COALESCE(wra.wishes, 0)), 0)::bigint AS period_wishes
                    FROM active_weddings aw
                    CROSS JOIN params p
                    LEFT JOIN wedding_views_agg wva ON wva.wedding_id = aw.id
                    LEFT JOIN wedding_rsvps_agg wra ON wra.wedding_id = aw.id
                    GROUP BY aw.template_key
                ) t
            ),
            '[]'::jsonb
        ),
        'topByViews', COALESCE(
            (
                SELECT jsonb_agg(row_to_json(tv.*) ORDER BY tv.view_count DESC, tv.rsvp_count DESC)
                FROM (
                    SELECT
                        aw.id AS wedding_id,
                        aw.slug,
                        aw.groom_name,
                        aw.bride_name,
                        aw.groom_full_name,
                        aw.template_key AS template,
                        aw.status,
                        aw.purchase_price,
                        aw.acquisition_channel,
                        COALESCE(wva.cnt, 0)::bigint AS view_count,
                        COALESCE(wra.rsvps, 0)::bigint AS rsvp_count,
                        COALESCE(wra.attending, 0)::bigint AS attending_count,
                        COALESCE(wra.guests, 0)::bigint AS guest_count,
                        COALESCE(wra.wishes, 0)::bigint AS wishes_count
                    FROM active_weddings aw
                    LEFT JOIN wedding_views_agg wva ON wva.wedding_id = aw.id
                    LEFT JOIN wedding_rsvps_agg wra ON wra.wedding_id = aw.id
                    WHERE COALESCE(wva.cnt, 0) > 0 OR COALESCE(wra.rsvps, 0) > 0
                    ORDER BY view_count DESC, rsvp_count DESC
                    LIMIT 8
                ) tv
            ),
            '[]'::jsonb
        ),
        'topByRsvps', COALESCE(
            (
                SELECT jsonb_agg(row_to_json(tr.*) ORDER BY tr.rsvp_count DESC, tr.view_count DESC)
                FROM (
                    SELECT
                        aw.id AS wedding_id,
                        aw.slug,
                        aw.groom_name,
                        aw.bride_name,
                        aw.groom_full_name,
                        aw.template_key AS template,
                        aw.status,
                        aw.purchase_price,
                        aw.acquisition_channel,
                        COALESCE(wva.cnt, 0)::bigint AS view_count,
                        COALESCE(wra.rsvps, 0)::bigint AS rsvp_count,
                        COALESCE(wra.attending, 0)::bigint AS attending_count,
                        COALESCE(wra.guests, 0)::bigint AS guest_count,
                        COALESCE(wra.wishes, 0)::bigint AS wishes_count
                    FROM active_weddings aw
                    LEFT JOIN wedding_views_agg wva ON wva.wedding_id = aw.id
                    LEFT JOIN wedding_rsvps_agg wra ON wra.wedding_id = aw.id
                    WHERE COALESCE(wra.rsvps, 0) > 0 OR COALESCE(wva.cnt, 0) > 0
                    ORDER BY rsvp_count DESC, view_count DESC
                    LIMIT 8
                ) tr
            ),
            '[]'::jsonb
        )
    );
$$;

REVOKE ALL ON FUNCTION public.get_platform_analytics_overview_range(date, date) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.get_platform_analytics_overview_range(date, date) TO service_role, authenticated;

COMMIT;
