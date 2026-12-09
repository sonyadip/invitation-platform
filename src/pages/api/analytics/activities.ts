import type { APIRoute } from 'astro';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAllRows } from '../../../lib/supabase';
import { jsonResponse, parseBoundedInt } from '../../../utils/http';
import { decodeHtmlEntities, isMissingRpcError } from '../../../utils/template-helpers';
import {
  ANALYTICS_EVENT_CONFIG,
  VENDOR_ANALYTICS_EVENT_TYPES,
  VENDOR_EVENT_TYPE_SET,
  getAnalyticsSinceIso,
  isWithinAnalyticsTimeRange,
  resolveAnalyticsAuth
} from '../../../services/analytics-api';

export const prerender = false;

const VENDOR_EVENT_IN_LIST = `(${VENDOR_ANALYTICS_EVENT_TYPES.join(',')})`;

function buildViewQuery(
  adminSupabase: SupabaseClient<any>,
  weddingId: string,
  selectCols: string,
  sinceIso: string | null,
  identifiedOnly = false,
  headOnly = false
) {
  let q = adminSupabase
    .from('invitation_views')
    .select(selectCols, headOnly ? { count: 'exact', head: true } : undefined)
    .eq('wedding_id', weddingId);
  if (sinceIso) q = q.gte('created_at', sinceIso);
  if (identifiedOnly) q = q.not('guest_name', 'is', null).neq('guest_name', '');
  return q;
}

function buildEventQuery(
  adminSupabase: SupabaseClient<any>,
  weddingId: string,
  selectCols: string,
  sinceIso: string | null,
  eventType: string,
  categoryFilter: string,
  identifiedOnly = false,
  headOnly = false
) {
  let q = adminSupabase
    .from('invitation_events')
    .select(selectCols, headOnly ? { count: 'exact', head: true } : undefined)
    .eq('wedding_id', weddingId);
  if (sinceIso) q = q.gte('created_at', sinceIso);
  if (eventType !== 'all' && eventType !== 'page_view') {
    q = q.eq('event_type', eventType);
  } else if (categoryFilter === 'vendor') {
    q = q.in('event_type', [...VENDOR_ANALYTICS_EVENT_TYPES]);
  } else if (categoryFilter === 'interaksi') {
    q = q.not('event_type', 'in', VENDOR_EVENT_IN_LIST);
  }
  if (identifiedOnly) q = q.not('guest_name', 'is', null).neq('guest_name', '');
  return q;
}

async function computeTagCountsFast(
  adminSupabase: SupabaseClient<any>,
  weddingId: string,
  sinceIso: string | null,
  eventType: string,
  rsvpMap: Map<string, any>
): Promise<{
  all: number;
  identified: number;
  interaksi: number;
  rsvp: number;
  vendor: number;
  kunjungan: number;
}> {
  const { data: rpcRows, error: rpcErr } = await adminSupabase.rpc('get_wedding_activity_counts', {
    p_wedding_id: weddingId,
    p_since: sinceIso,
    p_event_type: eventType
  });

  if (!rpcErr && Array.isArray(rpcRows) && rpcRows[0]) {
    const r = rpcRows[0] as any;
    return {
      all: Number(r.total_count || 0),
      identified: Number(r.identified_count || 0),
      interaksi: Number(r.interaksi_count || 0),
      rsvp: Number(r.rsvp_count || 0),
      vendor: Number(r.vendor_count || 0),
      kunjungan: Number(r.kunjungan_count || 0)
    };
  }

  if (rpcErr && !isMissingRpcError(rpcErr, ['get_wedding_activity_counts'])) {
    console.warn('[Activities] get_wedding_activity_counts warning, falling back:', rpcErr.message);
  }

  const includesViews = eventType === 'all' || eventType === 'page_view';
  const includesEvents = eventType !== 'page_view';
  const isSpecificVendor = eventType !== 'all' && VENDOR_EVENT_TYPE_SET.has(eventType);
  const isSpecificInteraksi = eventType !== 'all' && eventType !== 'page_view' && !isSpecificVendor;

  const [
    viewsTotalRes,
    viewsIdRes,
    eventsInteraksiRes,
    eventsVendorRes,
    eventsIdRes,
    viewGuests,
    eventGuests
  ] = await Promise.all([
    includesViews ? buildViewQuery(adminSupabase, weddingId, 'id', sinceIso, false, true) : Promise.resolve({ count: 0 }),
    includesViews ? buildViewQuery(adminSupabase, weddingId, 'id', sinceIso, true, true) : Promise.resolve({ count: 0 }),
    includesEvents && !isSpecificVendor
      ? buildEventQuery(adminSupabase, weddingId, 'id', sinceIso, eventType, isSpecificInteraksi ? 'all' : 'interaksi', false, true)
      : Promise.resolve({ count: 0 }),
    includesEvents && !isSpecificInteraksi
      ? buildEventQuery(adminSupabase, weddingId, 'id', sinceIso, eventType, isSpecificVendor ? 'all' : 'vendor', false, true)
      : Promise.resolve({ count: 0 }),
    includesEvents ? buildEventQuery(adminSupabase, weddingId, 'id', sinceIso, eventType, 'all', true, true) : Promise.resolve({ count: 0 }),
    includesViews && rsvpMap.size > 0
      ? fetchAllRows<any>((from, to) => buildViewQuery(adminSupabase, weddingId, 'guest_name', sinceIso, true).range(from, to), 1000, 5)
      : Promise.resolve([] as any[]),
    includesEvents && rsvpMap.size > 0
      ? fetchAllRows<any>((from, to) => buildEventQuery(adminSupabase, weddingId, 'guest_name', sinceIso, eventType, 'all', true).range(from, to), 1000, 5)
      : Promise.resolve([] as any[])
  ]);

  const kunjungan = Number((viewsTotalRes as any).count || 0);
  const interaksi = Number((eventsInteraksiRes as any).count || 0);
  const vendor = Number((eventsVendorRes as any).count || 0);
  const identified = Number((viewsIdRes as any).count || 0) + Number((eventsIdRes as any).count || 0);
  let rsvp = 0;
  for (const row of [...viewGuests, ...eventGuests]) {
    const gName = row?.guest_name ? decodeHtmlEntities(row.guest_name).trim().toLowerCase() : '';
    if (gName && rsvpMap.has(gName)) rsvp++;
  }

  return {
    all: kunjungan + interaksi + vendor,
    identified,
    interaksi,
    rsvp,
    vendor,
    kunjungan
  };
}

export const GET: APIRoute = async ({ url, locals, cookies }) => {
  try {
    const auth = await resolveAnalyticsAuth(url, locals, cookies);
    if (auth instanceof Response) return auth;
    const { adminSupabase, weddingId } = auth;

    const page = parseBoundedInt(url.searchParams.get('page'), 1, 1, 10000);
    const limit = parseBoundedInt(url.searchParams.get('limit'), 25, 1, 100);
    const category = (url.searchParams.get('category') || url.searchParams.get('tag') || 'all').trim();
    const eventType = (url.searchParams.get('eventType') || url.searchParams.get('event') || 'all').trim();
    const search = (url.searchParams.get('search') || '').trim().toLowerCase();
    const timeRange = url.searchParams.get('timeRange') || 'all';
    const now = Date.now();
    const sinceIso = getAnalyticsSinceIso(timeRange, now);

    const rsvpsRes = await adminSupabase
      .from('rsvps')
      .select('guest_name, attendance_status, guest_count')
      .eq('wedding_id', weddingId);

    const rsvpMap = new Map<string, any>();
    for (const r of rsvpsRes.data || []) {
      if (r.guest_name) {
        rsvpMap.set(r.guest_name.trim().toLowerCase(), r);
      }
    }

    const mapViewRows = (rows: any[]) =>
      rows.map((v) => {
        const conf = ANALYTICS_EVENT_CONFIG['page_view'];
        const dt = v.device_type || 'mobile';
        const isGuest = !!v.guest_name;
        const gName = v.guest_name ? decodeHtmlEntities(v.guest_name) : null;
        const rsvp = gName ? rsvpMap.get(gName.trim().toLowerCase()) : null;

        return {
          id: `v-${v.id}`,
          type: 'view',
          eventType: 'page_view',
          category: 'kunjungan',
          categoryLabel: conf.categoryLabel,
          label: conf.label,
          desc: conf.desc,
          icon: conf.icon,
          badgeClass: conf.badgeClass,
          iconBg: conf.iconBg,
          iconColor: conf.iconColor,
          guestName: gName,
          isGuest,
          hasRsvp: !!rsvp,
          rsvpStatus: rsvp?.attendance_status || null,
          rsvpPax: rsvp?.guest_count || null,
          metadata: { referrer: v.referrer },
          deviceType: dt,
          deviceModel: dt === 'desktop' ? 'Komputer Desktop' : dt === 'tablet' ? 'Tablet' : 'Smartphone',
          browser: (v.browser && v.browser !== 'Other' ? v.browser : null) || 'Unknown',
          os: v.os || 'Unknown',
          source: v.referrer ? (v.referrer.includes('whatsapp') ? 'WhatsApp' : v.referrer.includes('instagram') ? 'Instagram' : 'Tautan Langsung') : 'Tautan Langsung / WhatsApp',
          city: v.city || null,
          country: v.country || null,
          createdAt: v.created_at
        };
      });

    const mapEventRows = (rows: any[]) =>
      rows.map((ev) => {
        const conf = ANALYTICS_EVENT_CONFIG[ev.event_type] || ANALYTICS_EVENT_CONFIG['page_view'];
        const isGuest = !!ev.guest_name;
        const gName = ev.guest_name ? decodeHtmlEntities(ev.guest_name) : null;
        const rsvp = gName ? rsvpMap.get(gName.trim().toLowerCase()) : null;

        return {
          id: `ev-${ev.id}`,
          type: 'event',
          eventType: ev.event_type,
          category: conf.category,
          categoryLabel: conf.categoryLabel,
          label: conf.label,
          desc: conf.desc,
          icon: conf.icon,
          badgeClass: conf.badgeClass,
          iconBg: conf.iconBg,
          iconColor: conf.iconColor,
          guestName: gName,
          isGuest,
          hasRsvp: !!rsvp,
          rsvpStatus: rsvp?.attendance_status || null,
          rsvpPax: rsvp?.guest_count || null,
          metadata: ev.metadata || {},
          deviceType: 'mobile',
          deviceModel: 'Smartphone',
          browser: '',
          os: '',
          source: 'Link Undangan',
          city: null,
          country: null,
          createdAt: ev.created_at
        };
      });

    const canUseBoundedSlice = !search && category !== 'rsvp';
    if (canUseBoundedSlice) {
      const tagCounts = await computeTagCountsFast(adminSupabase, weddingId, sinceIso, eventType, rsvpMap);
      const totalCount =
        category === 'identified'
          ? tagCounts.identified
          : category === 'interaksi'
            ? tagCounts.interaksi
            : category === 'vendor'
              ? tagCounts.vendor
              : category === 'kunjungan'
                ? tagCounts.kunjungan
                : tagCounts.all;

      const totalPages = Math.ceil(totalCount / limit) || 1;
      const currentPage = Math.min(Math.max(1, page), totalPages);
      const start = (currentPage - 1) * limit;
      const needed = Math.min(start + limit, 5000);

      const needViews =
        totalCount > 0 &&
        needed > 0 &&
        (eventType === 'all' || eventType === 'page_view') &&
        category !== 'interaksi' &&
        category !== 'vendor';

      const eventCategoryConflict =
        eventType !== 'all' &&
        eventType !== 'page_view' &&
        ((category === 'vendor' && !VENDOR_EVENT_TYPE_SET.has(eventType)) ||
          (category === 'interaksi' && VENDOR_EVENT_TYPE_SET.has(eventType)));

      const needEvents =
        totalCount > 0 &&
        needed > 0 &&
        eventType !== 'page_view' &&
        category !== 'kunjungan' &&
        !eventCategoryConflict;

      const identifiedOnly = category === 'identified';
      const maxBatches = Math.max(1, Math.ceil(needed / 1000));

      const [viewsSlice, eventsSlice] = await Promise.all([
        needViews
          ? fetchAllRows<any>(
              (from, to) =>
                buildViewQuery(
                  adminSupabase,
                  weddingId,
                  'id, guest_name, device_type, os, browser, city, country, referrer, created_at',
                  sinceIso,
                  identifiedOnly
                )
                  .order('created_at', { ascending: false })
                  .range(from, Math.min(to, needed - 1)),
              Math.min(needed, 1000),
              maxBatches
            )
          : Promise.resolve([] as any[]),
        needEvents
          ? fetchAllRows<any>(
              (from, to) =>
                buildEventQuery(
                  adminSupabase,
                  weddingId,
                  'id, event_type, guest_name, metadata, created_at',
                  sinceIso,
                  eventType,
                  category === 'vendor' || category === 'interaksi' ? category : 'all',
                  identifiedOnly
                )
                  .order('created_at', { ascending: false })
                  .range(from, Math.min(to, needed - 1)),
              Math.min(needed, 1000),
              maxBatches
            )
          : Promise.resolve([] as any[])
      ]);

      const merged = [...mapViewRows(viewsSlice), ...mapEventRows(eventsSlice)]
        .filter((item) => isWithinAnalyticsTimeRange(item.createdAt, timeRange, now))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

      return jsonResponse({
        items: merged.slice(start, start + limit),
        totalCount,
        totalPages,
        currentPage,
        limit,
        tagCounts
      });
    }

    const fetchViews = eventType === 'all' || eventType === 'page_view';
    const fetchEvents = eventType !== 'page_view';

    const [viewsData, eventsData] = await Promise.all([
      fetchViews
        ? fetchAllRows<any>(
            (from, to) =>
              buildViewQuery(
                adminSupabase,
                weddingId,
                'id, guest_name, device_type, os, browser, city, country, referrer, created_at',
                sinceIso
              )
                .order('created_at', { ascending: false })
                .range(from, to),
            1000,
            5
          )
        : Promise.resolve([] as any[]),
      fetchEvents
        ? fetchAllRows<any>(
            (from, to) =>
              buildEventQuery(
                adminSupabase,
                weddingId,
                'id, event_type, guest_name, metadata, created_at',
                sinceIso,
                eventType,
                'all'
              )
                .order('created_at', { ascending: false })
                .range(from, to),
            1000,
            5
          )
        : Promise.resolve([] as any[])
    ]);

    const allActivities = [...mapViewRows(viewsData), ...mapEventRows(eventsData)].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    const timeAndSearchFiltered = allActivities.filter((item) => {
      if (!isWithinAnalyticsTimeRange(item.createdAt, timeRange, now)) return false;
      if (search) {
        const searchBlob = `${item.guestName || ''} ${item.label} ${item.desc} ${item.browser} ${item.deviceModel} ${item.source} ${item.city || ''} ${item.metadata?.target || ''} ${item.metadata?.href || ''}`.toLowerCase();
        if (!searchBlob.includes(search)) return false;
      }
      if (eventType !== 'all' && item.eventType !== eventType) return false;
      return true;
    });

    const tagCounts = {
      all: timeAndSearchFiltered.length,
      identified: timeAndSearchFiltered.filter(i => i.isGuest).length,
      interaksi: timeAndSearchFiltered.filter(i => i.category === 'interaksi').length,
      rsvp: timeAndSearchFiltered.filter(i => i.hasRsvp).length,
      vendor: timeAndSearchFiltered.filter(i => i.category === 'vendor').length,
      kunjungan: timeAndSearchFiltered.filter(i => i.category === 'kunjungan').length
    };

    const finalFiltered = timeAndSearchFiltered.filter((item) => {
      if (category === 'identified' && !item.isGuest) return false;
      if (category === 'interaksi' && item.category !== 'interaksi') return false;
      if (category === 'rsvp' && !item.hasRsvp) return false;
      if (category === 'vendor' && item.category !== 'vendor') return false;
      if (category === 'kunjungan' && item.category !== 'kunjungan') return false;
      return true;
    });

    const totalCount = finalFiltered.length;
    const totalPages = Math.ceil(totalCount / limit) || 1;
    const currentPage = Math.min(Math.max(1, page), totalPages);
    const start = (currentPage - 1) * limit;
    const paginatedItems = finalFiltered.slice(start, start + limit);

    return jsonResponse({
      items: paginatedItems,
      totalCount,
      totalPages,
      currentPage,
      limit,
      tagCounts
    });
  } catch (error: any) {
    console.error('Activities API error:', error);
    return jsonResponse({ error: error?.message || 'Failed to fetch activities' }, 500);
  }
};
