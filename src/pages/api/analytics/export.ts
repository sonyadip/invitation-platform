import type { APIRoute } from 'astro';
import { jsonResponse } from '../../../utils/http';
import {
  buildGuestEventOptions,
  decodeHtmlEntities,
  getEventSessionLabels,
  isMissingColumnError,
  normalizeEventGroup,
  normalizeGuestNameKey
} from '../../../utils/template-helpers';
import { ANALYTICS_EVENT_CONFIG, resolveAnalyticsAuth } from '../../../services/analytics-api';

export const prerender = false;

export const GET: APIRoute = async ({ url, locals, cookies }) => {
  try {
    const auth = await resolveAnalyticsAuth(url, locals, cookies);
    if (auth instanceof Response) return auth;
    const { adminSupabase, weddingId } = auth;

    const fetchSent = async () => {
      const full = await adminSupabase
        .from('sent_invitations')
        .select('guest_name, event_group')
        .eq('wedding_id', weddingId);
      if (full.error && isMissingColumnError(full.error, ['event_group'])) {
        return { data: [] as any[] };
      }
      return full;
    };

    const fetchSettings = async () => {
      const full = await adminSupabase
        .from('invitation_settings')
        .select('double_event_enabled, theme_config')
        .eq('wedding_id', weddingId)
        .maybeSingle();
      if (full.error && isMissingColumnError(full.error, ['double_event_enabled'])) {
        return { data: null };
      }
      return full;
    };

    const [viewsRes, eventsRes, rsvpsRes, sentRes, settingsRes, eventRowsRes] = await Promise.all([
      adminSupabase
        .from('invitation_views')
        .select('id, guest_name, device_type, os, browser, city, country, referrer, created_at')
        .eq('wedding_id', weddingId)
        .order('created_at', { ascending: false }),
      adminSupabase
        .from('invitation_events')
        .select('id, event_type, guest_name, metadata, created_at')
        .eq('wedding_id', weddingId)
        .order('created_at', { ascending: false }),
      adminSupabase
        .from('rsvps')
        .select('guest_name, attendance_status, guest_count, message')
        .eq('wedding_id', weddingId),
      fetchSent(),
      fetchSettings(),
      adminSupabase
        .from('wedding_events')
        .select('event_name, start_time, end_time')
        .eq('wedding_id', weddingId)
        .order('sort_order', { ascending: true })
    ]);

    const doubleEventEnabled = Boolean((settingsRes.data as any)?.double_event_enabled);
    const sessionLabels = getEventSessionLabels((settingsRes.data as any)?.theme_config?.content, eventRowsRes.data?.length || 0);
    const eventOptions = doubleEventEnabled ? buildGuestEventOptions(eventRowsRes.data || [], sessionLabels) : [];
    const sessionShortMap = new Map(eventOptions.map((o) => [o.value, o.shortLabel]));

    const guestSessionMap = new Map<string, string>();
    if (doubleEventEnabled) {
      for (const s of (sentRes.data || []) as any[]) {
        const key = normalizeGuestNameKey(s.guest_name);
        if (key) {
          const group = normalizeEventGroup(s.event_group, eventOptions);
          guestSessionMap.set(key, sessionShortMap.get(group) || group);
        }
      }
    }

    const rsvpMap = new Map<string, any>();
    for (const r of rsvpsRes.data || []) {
      const key = normalizeGuestNameKey(r.guest_name);
      if (key) {
        rsvpMap.set(key, r);
      }
    }

    const viewItems = (viewsRes.data || []).map((v) => {
      const gName = v.guest_name ? decodeHtmlEntities(v.guest_name) : null;
      const gKey = gName ? normalizeGuestNameKey(gName) : '';
      const rsvp = gKey ? rsvpMap.get(gKey) : null;
      return {
        guestName: gName || 'Anonim',
        isGuest: !!gName,
        session: gKey && guestSessionMap.has(gKey) ? guestSessionMap.get(gKey) : (doubleEventEnabled ? (eventOptions[0]?.shortLabel || 'Event A') : '-'),
        rsvpStatus: rsvp ? (rsvp.attendance_status === 'attending' ? `Hadir (${rsvp.guest_count}pax)` : rsvp.attendance_status === 'declined' ? 'Tidak Hadir' : 'Ragu') : 'Belum RSVP',
        activity: 'Kunjungan Halaman',
        detail: v.referrer ? `Referrer: ${v.referrer}` : 'Tautan Langsung / WhatsApp',
        device: `${v.device_type || 'mobile'} - ${v.browser || 'Unknown'} (${v.os || 'Unknown'})`,
        location: v.city ? `${v.city}${v.country ? `, ${v.country}` : ''}` : '-',
        createdAt: v.created_at
      };
    });

    const eventItems = (eventsRes.data || []).map((ev) => {
      const gName = ev.guest_name ? decodeHtmlEntities(ev.guest_name) : null;
      const gKey = gName ? normalizeGuestNameKey(gName) : '';
      const rsvp = gKey ? rsvpMap.get(gKey) : null;
      const eventMeta = ANALYTICS_EVENT_CONFIG[ev.event_type];
      return {
        guestName: gName || 'Anonim',
        isGuest: !!gName,
        session: gKey && guestSessionMap.has(gKey) ? guestSessionMap.get(gKey) : (doubleEventEnabled ? (eventOptions[0]?.shortLabel || 'Event A') : '-'),
        rsvpStatus: rsvp ? (rsvp.attendance_status === 'attending' ? `Hadir (${rsvp.guest_count}pax)` : rsvp.attendance_status === 'declined' ? 'Tidak Hadir' : 'Ragu') : 'Belum RSVP',
        activity: eventMeta?.exportLabel || eventMeta?.label || ev.event_type,
        detail: ev.metadata ? JSON.stringify(ev.metadata) : '-',
        device: 'Smartphone',
        location: '-',
        createdAt: ev.created_at
      };
    });

    const allActivities = [...viewItems, ...eventItems].sort((a, b) => {
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

    return jsonResponse({
      items: allActivities,
      total: allActivities.length
    });
  } catch (error: any) {
    console.error('Export API error:', error);
    return jsonResponse({ error: error?.message || 'Failed to export activities' }, 500);
  }
};
