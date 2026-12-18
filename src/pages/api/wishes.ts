import type { APIRoute } from 'astro';
import { supabase } from '../../lib/supabase';
import { getSupabaseAdmin, hasWeddingWriteAccess } from '../../lib/supabase-admin';
import { findRegisteredGuestByName } from '../../services/invitation';
import { isInvitationUnlocked } from '../../services/invitation-runtime';
import { jsonResponse, parseBoundedInt } from '../../utils/http';
import { getSessionFromCookies } from '../../utils/session';
import { decodeHtmlEntities, extractGuestQueryParam, isMissingColumnError, normalizeGuestQueryParam } from '../../utils/template-helpers';
import { buildMockWishes, isNonLiveInvitationId } from '../../services/invitation-preview';

export const prerender = false;

export const GET: APIRoute = async ({ url, cookies, locals }) => {
  try {
    const weddingId = url.searchParams.get('weddingId');
    const guestName = normalizeGuestQueryParam(url.searchParams.get('guestName')) || extractGuestQueryParam(url);
    const pageParam = url.searchParams.get('page');
    const offsetParam = url.searchParams.get('offset');
    const limit = parseBoundedInt(url.searchParams.get('limit'), 4, 1, 50);

    if (!weddingId) {
      return jsonResponse({ error: 'weddingId is required.' }, 400);
    }

    let offset = 0;
    if (pageParam !== null) {
      const page = parseBoundedInt(pageParam, 1, 1, Number.MAX_SAFE_INTEGER);
      offset = (page - 1) * limit;
    } else if (offsetParam !== null) {
      offset = parseBoundedInt(offsetParam, 0, 0, Number.MAX_SAFE_INTEGER);
    }

    if (isNonLiveInvitationId(weddingId)) {
      const isMetatah = weddingId.includes('metatah');
      const mockWishes = buildMockWishes(weddingId, isMetatah);

      const items = mockWishes.slice(offset, offset + limit);
      const total = mockWishes.length;
      const totalPages = Math.ceil(total / limit);
      const currentPage = Math.floor(offset / limit) + 1;

      return jsonResponse({
        items,
        total,
        page: currentPage,
        totalPages,
        hasMore: offset + limit < total
      });
    }

    let settings: any = null;
    const fullSettingsRes = await (supabase
      .from('invitation_settings')
      .select('private_guest_only, maintenance_mode, password_protection_enabled, access_password')
      .eq('wedding_id', weddingId)
      .maybeSingle() as any);

    if (fullSettingsRes.error && isMissingColumnError(fullSettingsRes.error, ['private_guest_only'])) {
      const fallbackRes = await (supabase
        .from('invitation_settings')
        .select('maintenance_mode, password_protection_enabled, access_password')
        .eq('wedding_id', weddingId)
        .maybeSingle() as any);
      if (fallbackRes.error) throw fallbackRes.error;
      settings = fallbackRes.data;
    } else if (fullSettingsRes.error) {
      throw fullSettingsRes.error;
    } else {
      settings = fullSettingsRes.data;
    }

    const needsPasswordCheck = Boolean(settings?.password_protection_enabled && settings?.access_password);
    if (settings?.private_guest_only || settings?.maintenance_mode || needsPasswordCheck) {
      const session = locals.session || await getSessionFromCookies(cookies);
      const isAuthorizedSession = session
        ? await hasWeddingWriteAccess(await getSupabaseAdmin(locals.runtime?.env), session, weddingId)
        : false;
      if (!isAuthorizedSession) {
        if (settings?.maintenance_mode) {
          return jsonResponse({ error: 'Undangan sedang dalam pemeliharaan.' }, 403);
        }
        if (needsPasswordCheck && !(await isInvitationUnlocked(cookies, weddingId, settings.access_password))) {
          return jsonResponse({ error: 'Undangan terproteksi kata sandi.' }, 403);
        }
        if (settings?.private_guest_only) {
          const matched = guestName
            ? await findRegisteredGuestByName(weddingId, guestName, locals.runtime?.env)
            : null;
          if (!matched) {
            return jsonResponse({ error: 'Undangan bersifat privat.' }, 403);
          }
        }
      }
    }

    const { data, count, error } = await supabase
      .from('rsvps')
      .select('id, guest_name, attendance_status, message, created_at', { count: 'exact' })
      .eq('wedding_id', weddingId)
      .not('message', 'is', null)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (error) throw error;

    const items = (data || []).map((w) => ({
      ...w,
      guest_name: decodeHtmlEntities(w.guest_name),
      message: decodeHtmlEntities(w.message)
    }));
    const total = count || 0;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const currentPage = Math.floor(offset / limit) + 1;

    return jsonResponse({
      items,
      total,
      page: currentPage,
      totalPages,
      hasMore: offset + limit < total
    });
  } catch (error: any) {
    console.error('Wishes load api error:', error);
    return jsonResponse({ error: error.message || 'Failed to load wishes.' }, 500);
  }
};
