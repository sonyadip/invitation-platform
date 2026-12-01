import type { APIRoute } from 'astro';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAllRows } from '../../lib/supabase';
import { getSupabaseAdmin, hasWeddingWriteAccess } from '../../lib/supabase-admin';
import { jsonResponse } from '../../utils/http';
import { getSessionFromCookies } from '../../utils/session';
import {
  buildGuestEventOptions,
  getEventSessionLabels,
  isMissingColumnError,
  normalizeEventGroup,
  normalizeGuestNameKey
} from '../../utils/template-helpers';

export const prerender = false;

export { normalizeGuestNameKey };

const BASE_GUEST_COLS = 'id, guest_name, phone, opened_at, last_opened_at, open_count, created_at';
const FULL_GUEST_COLS = `${BASE_GUEST_COLS}, event_group`;

async function fetchExistingGuestRows(adminSupabase: SupabaseClient<any>, weddingId: string) {
  return fetchAllRows<{ id: string; guest_name: string }>(
    (from, to) =>
      adminSupabase
        .from('sent_invitations')
        .select('id, guest_name')
        .eq('wedding_id', weddingId)
        .range(from, to),
    1000,
    10
  );
}

function buildGuestKeySet(rows: Array<{ id: string; guest_name: string }>, excludeId?: string): Set<string> {
  const keys = new Set<string>();
  for (const row of rows) {
    if (excludeId && String(row.id) === String(excludeId)) continue;
    const key = normalizeGuestNameKey(row.guest_name);
    if (key) keys.add(key);
  }
  return keys;
}

function normalizeGuestDisplayName(name: unknown): string {
  return String(name || '').trim().replace(/\s+/g, ' ');
}

export const POST: APIRoute = async ({ request, cookies, locals }) => {
  try {
    const session = locals.session || await getSessionFromCookies(cookies);
    if (!session) {
      return jsonResponse({ error: 'Unauthorized: Sesi tidak valid atau telah berakhir.' }, 401);
    }

    const payload = await request.json();
    const { weddingId, name, phone, eventGroup, guests } = payload;

    if (!weddingId) {
      return jsonResponse({ error: 'weddingId is required' }, 400);
    }

    const adminSupabase = await getSupabaseAdmin(locals.runtime?.env);
    const isAuthorized = await hasWeddingWriteAccess(adminSupabase, session, weddingId);
    if (!isAuthorized) {
      return jsonResponse({ error: 'Forbidden: Anda tidak memiliki akses ke data undangan ini.' }, 403);
    }

    const existingRows = await fetchExistingGuestRows(adminSupabase, weddingId);
    const existingKeys = buildGuestKeySet(existingRows);

    if (Array.isArray(guests) && guests.length > 0) {
      const validGuests = guests.filter((g: any) => g && g.name && String(g.name).trim());
      if (validGuests.length === 0) {
        return jsonResponse({ error: 'Tidak ada data tamu valid untuk diimpor.' }, 400);
      }

      const [{ data: settingsRow }, { data: eventRows }] = await Promise.all([
        adminSupabase
          .from('invitation_settings')
          .select('theme_config')
          .eq('wedding_id', weddingId)
          .maybeSingle(),
        adminSupabase
          .from('wedding_events')
          .select('event_name, start_time')
          .eq('wedding_id', weddingId)
          .order('sort_order', { ascending: true })
      ]);
      const content = (settingsRow as any)?.theme_config?.content || {};
      const sessionLabels = getEventSessionLabels(content, eventRows?.length || 0);
      const eventOptions = buildGuestEventOptions(eventRows || [], sessionLabels);

      const uniqueGuests: Array<{ name: string; phone: string | null; eventGroup: string }> = [];
      let skippedDuplicates = 0;

      for (const g of validGuests) {
        const cleanName = normalizeGuestDisplayName(g.name);
        const key = normalizeGuestNameKey(cleanName);
        if (!key || existingKeys.has(key)) {
          skippedDuplicates += 1;
          continue;
        }
        existingKeys.add(key);
        uniqueGuests.push({
          name: cleanName,
          phone: g.phone ? String(g.phone).trim() : null,
          eventGroup: normalizeEventGroup(g.eventGroup ?? g.event ?? g.session, eventOptions)
        });
      }

      if (uniqueGuests.length === 0) {
        return jsonResponse(
          {
            error: 'Semua nama tamu dalam file sudah terdaftar di daftar tamu.',
            duplicate: true,
            skippedDuplicates
          },
          409
        );
      }

      const { data: allPastViews } = await adminSupabase
        .from('invitation_views')
        .select('guest_name, created_at')
        .eq('wedding_id', weddingId)
        .not('guest_name', 'is', null)
        .order('created_at', { ascending: true })
        .limit(500);

      const pastViewsMap = new Map<string, { first: string; last: string; count: number }>();
      if (allPastViews) {
        for (const pv of allPastViews) {
          const key = normalizeGuestNameKey(pv.guest_name);
          if (!key) continue;
          const existing = pastViewsMap.get(key);
          if (!existing) {
            pastViewsMap.set(key, { first: pv.created_at, last: pv.created_at, count: 1 });
          } else {
            existing.last = pv.created_at;
            existing.count += 1;
          }
        }
      }

      const recordsToInsert = uniqueGuests.map((g) => {
        const past = pastViewsMap.get(normalizeGuestNameKey(g.name));
        return {
          wedding_id: weddingId,
          guest_name: g.name,
          phone: g.phone,
          event_group: g.eventGroup,
          opened_at: past ? past.first : null,
          last_opened_at: past ? past.last : null,
          open_count: past ? past.count : 0
        };
      });

      let { data, error } = await adminSupabase
        .from('sent_invitations')
        .insert(recordsToInsert)
        .select(FULL_GUEST_COLS);

      if (error && isMissingColumnError(error, ['event_group'])) {
        if (uniqueGuests.some((g) => g.eventGroup !== 'event_a')) {
          return jsonResponse(
            { error: 'Kolom event_group belum tersedia di database. Jalankan migrasi SQL terlebih dahulu.' },
            400
          );
        }
        const legacyRecords = recordsToInsert.map(({ event_group: _eg, ...rest }) => rest);
        const retry = await adminSupabase.from('sent_invitations').insert(legacyRecords).select(BASE_GUEST_COLS);
        data = retry.data?.map((row: any) => ({ ...row, event_group: 'event_a' })) ?? null;
        error = retry.error;
      }

      if (error) throw error;

      const insertedItems = data || [];
      const message = skippedDuplicates > 0
        ? `${insertedItems.length} tamu berhasil ditambahkan (${skippedDuplicates} nama duplikat dilewati).`
        : `${insertedItems.length} tamu berhasil ditambahkan.`;

      return jsonResponse({
        success: true,
        message,
        skippedDuplicates,
        items: insertedItems
      });
    }

    if (!name || !String(name).trim()) {
      return jsonResponse({ error: 'Nama tamu (name) diperlukan.' }, 400);
    }

    const cleanName = normalizeGuestDisplayName(name);
    const guestKey = normalizeGuestNameKey(cleanName);
    if (existingKeys.has(guestKey)) {
      return jsonResponse(
        { error: `Nama tamu "${cleanName}" sudah terdaftar dalam daftar.`, duplicate: true },
        409
      );
    }

    const resolvedEventGroup = normalizeEventGroup(eventGroup);
    const escapedName = cleanName.replace(/[\\%_]/g, '\\$&');
    const { data: pastViews } = await adminSupabase
      .from('invitation_views')
      .select('created_at')
      .eq('wedding_id', weddingId)
      .ilike('guest_name', escapedName)
      .order('created_at', { ascending: true })
      .limit(100);

    let openedAt: string | null = null;
    let lastOpenedAt: string | null = null;
    let openCount = 0;

    if (pastViews && pastViews.length > 0) {
      openedAt = pastViews[0].created_at;
      lastOpenedAt = pastViews[pastViews.length - 1].created_at;
      openCount = pastViews.length;
    }

    const insertPayload = {
      wedding_id: weddingId,
      guest_name: cleanName,
      phone: phone ? String(phone).trim() : null,
      event_group: resolvedEventGroup,
      opened_at: openedAt,
      last_opened_at: lastOpenedAt,
      open_count: openCount
    };

    let { data, error } = await adminSupabase
      .from('sent_invitations')
      .insert(insertPayload)
      .select(FULL_GUEST_COLS)
      .single();

    if (error && isMissingColumnError(error, ['event_group'])) {
      if (resolvedEventGroup !== 'event_a') {
        return jsonResponse(
          { error: 'Kolom event_group belum tersedia di database. Jalankan migrasi SQL terlebih dahulu.' },
          400
        );
      }
      const { event_group: _eg, ...legacyPayload } = insertPayload;
      const retry = await adminSupabase
        .from('sent_invitations')
        .insert(legacyPayload)
        .select(BASE_GUEST_COLS)
        .single();
      data = retry.data ? { ...(retry.data as any), event_group: 'event_a' } : null;
      error = retry.error;
    }

    if (error) throw error;

    return jsonResponse({
      success: true,
      message: 'Guest added successfully',
      item: data
    });
  } catch (error: any) {
    console.error('Guests API POST error:', error);
    return jsonResponse({ error: error.message || 'Failed to add guest' }, 500);
  }
};

export const PATCH: APIRoute = async ({ request, cookies, locals }) => {
  try {
    const session = locals.session || await getSessionFromCookies(cookies);
    if (!session) {
      return jsonResponse({ error: 'Unauthorized: Sesi tidak valid atau telah berakhir.' }, 401);
    }

    const payload = await request.json();
    const { id, name, phone, eventGroup } = payload;

    if (!id) {
      return jsonResponse({ error: 'id is required' }, 400);
    }

    const cleanName = normalizeGuestDisplayName(name);
    if (!cleanName) {
      return jsonResponse({ error: 'Nama tamu tidak boleh kosong.' }, 400);
    }

    const adminSupabase = await getSupabaseAdmin(locals.runtime?.env);
    const { data: guestRecord, error: lookupError } = await adminSupabase
      .from('sent_invitations')
      .select('id, wedding_id')
      .eq('id', id)
      .maybeSingle();

    if (lookupError || !guestRecord) {
      return jsonResponse({ error: 'Tamu tidak ditemukan.' }, 404);
    }

    const isAuthorized = await hasWeddingWriteAccess(adminSupabase, session, guestRecord.wedding_id);
    if (!isAuthorized) {
      return jsonResponse({ error: 'Forbidden: Anda tidak memiliki akses ke data tamu ini.' }, 403);
    }

    const existingRows = await fetchExistingGuestRows(adminSupabase, guestRecord.wedding_id);
    const otherKeys = buildGuestKeySet(existingRows, guestRecord.id);
    if (otherKeys.has(normalizeGuestNameKey(cleanName))) {
      return jsonResponse(
        { error: `Nama tamu "${cleanName}" sudah terdaftar dalam daftar.`, duplicate: true },
        409
      );
    }

    const resolvedEventGroup = normalizeEventGroup(eventGroup);
    const updatePayload = {
      guest_name: cleanName,
      phone: phone ? String(phone).trim() : null,
      event_group: resolvedEventGroup
    };

    let { data, error } = await adminSupabase
      .from('sent_invitations')
      .update(updatePayload)
      .eq('id', id)
      .select(FULL_GUEST_COLS)
      .single();

    if (error && isMissingColumnError(error, ['event_group'])) {
      if (resolvedEventGroup !== 'event_a') {
        return jsonResponse(
          { error: 'Kolom event_group belum tersedia di database. Jalankan migrasi SQL terlebih dahulu.' },
          400
        );
      }
      const { event_group: _eg, ...legacyUpdate } = updatePayload;
      const retry = await adminSupabase
        .from('sent_invitations')
        .update(legacyUpdate)
        .eq('id', id)
        .select(BASE_GUEST_COLS)
        .single();
      data = retry.data ? { ...(retry.data as any), event_group: 'event_a' } : null;
      error = retry.error;
    }

    if (error) throw error;

    return jsonResponse({
      success: true,
      message: 'Data tamu berhasil diperbarui.',
      item: data
    });
  } catch (error: any) {
    console.error('Guests API PATCH error:', error);
    return jsonResponse({ error: error.message || 'Gagal memperbarui data tamu.' }, 500);
  }
};

export const DELETE: APIRoute = async ({ request, cookies, locals }) => {
  try {
    const session = locals.session || await getSessionFromCookies(cookies);
    if (!session) {
      return jsonResponse({ error: 'Unauthorized: Sesi tidak valid atau telah berakhir.' }, 401);
    }

    const payload = await request.json();
    const { id } = payload;

    if (!id) {
      return jsonResponse({ error: 'id is required' }, 400);
    }

    const adminSupabase = await getSupabaseAdmin(locals.runtime?.env);

    if (session.role !== 'admin') {
      const { data: guestRecord } = await adminSupabase
        .from('sent_invitations')
        .select('wedding_id')
        .eq('id', id)
        .single();

      if (!guestRecord) {
        return jsonResponse({ error: 'Tamu tidak ditemukan.' }, 404);
      }

      const isAuthorized = await hasWeddingWriteAccess(adminSupabase, session, guestRecord.wedding_id);
      if (!isAuthorized) {
        return jsonResponse({ error: 'Forbidden: Anda tidak memiliki akses untuk menghapus data ini.' }, 403);
      }
    }

    const { error } = await adminSupabase
      .from('sent_invitations')
      .delete()
      .eq('id', id);

    if (error) throw error;

    return jsonResponse({
      success: true,
      message: 'Guest deleted successfully'
    });
  } catch (error: any) {
    console.error('Guests API DELETE error:', error);
    return jsonResponse({ error: error.message || 'Failed to delete guest' }, 500);
  }
};
