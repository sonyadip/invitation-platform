import type { APIRoute } from 'astro';
import { getSupabaseAdmin } from '../../../lib/supabase-admin';
import { syncGuestReadReceipt } from '../../../services/view-tracking';
import { jsonResponse } from '../../../utils/http';
import { isLiveTrackingEnvironment } from '../../../utils/analytics';

export const prerender = false;

const ALLOWED_EVENTS = new Set([
  'open_cover',
  'click_maps',
  'click_calendar',
  'copy_gift',
  'play_music',
  'pause_music',
  'play_video',
  'click_wishes',
  'click_rsvp',
  'view_gallery',
  'click_participant',
  'click_couple_instagram',
  'click_vendor_whatsapp',
  'click_vendor_instagram',
  'click_vendor_site'
]);

export const POST: APIRoute = async ({ request, url, locals }) => {
  try {
    if (!isLiveTrackingEnvironment(url.hostname)) {
      return jsonResponse({ success: true, ignored: 'local_environment' });
    }
    let payload: any = null;
    try {
      payload = await request.json();
    } catch {
      const rawText = await request.text().catch(() => '');
      if (rawText) {
        try {
          payload = JSON.parse(rawText);
        } catch {
          payload = null;
        }
      }
    }

    if (!payload || typeof payload !== 'object') {
      return jsonResponse({ error: 'Invalid JSON payload' }, 400);
    }

    const { weddingId, eventType, guestName, metadata } = payload;

    if (!weddingId || typeof weddingId !== 'string') {
      return jsonResponse({ error: 'weddingId is required' }, 400);
    }

    if (!eventType || !ALLOWED_EVENTS.has(eventType)) {
      return jsonResponse({ error: 'Invalid or unsupported eventType' }, 400);
    }

    const runtimeEnv = locals.runtime?.env;
    const adminSupabase = await getSupabaseAdmin(runtimeEnv);
    const twoSecondsAgo = new Date(Date.now() - 2000).toISOString();
    const sanitizedGuest = guestName ? String(guestName).trim().slice(0, 255) : null;

    let checkQuery = adminSupabase
      .from('invitation_events')
      .select('id, metadata')
      .eq('wedding_id', weddingId)
      .eq('event_type', eventType)
      .gte('created_at', twoSecondsAgo);

    if (sanitizedGuest) {
      checkQuery = checkQuery.eq('guest_name', sanitizedGuest);
    } else {
      checkQuery = checkQuery.is('guest_name', null);
    }

    const { data: recentEvents } = await checkQuery.limit(5);
    if (recentEvents && recentEvents.length > 0) {
      const currentTarget = metadata?.participantName || metadata?.accountName || metadata?.target || null;
      if (currentTarget) {
        const isDuplicate = recentEvents.some(
          (re: any) => (re.metadata?.participantName || re.metadata?.accountName || re.metadata?.target) === currentTarget
        );
        if (isDuplicate) {
          return jsonResponse({ success: true, deduped: true });
        }
      } else {
        return jsonResponse({ success: true, deduped: true });
      }
    }

    const [{ error }] = await Promise.all([
      adminSupabase.from('invitation_events').insert({
        wedding_id: weddingId,
        event_type: eventType,
        guest_name: sanitizedGuest,
        metadata: metadata && typeof metadata === 'object' ? metadata : {}
      }),
      eventType === 'open_cover' && sanitizedGuest
        ? syncGuestReadReceipt({
            weddingId,
            guestName: sanitizedGuest,
            runtimeEnv,
            adminSupabase,
            onlyIfUnopened: true
          })
        : Promise.resolve()
    ]);

    if (error) {
      console.warn('Analytics event tracking error:', error.message);
      return jsonResponse({ success: false, message: error.message });
    }

    return jsonResponse({ success: true });
  } catch (error: any) {
    console.error('Track API error:', error);
    return jsonResponse({ error: error.message || 'Failed to track event' }, 500);
  }
};
