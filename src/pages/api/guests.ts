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
  normalizeGuestNameKey,
  normalizeIndonesianPhone,
  type GuestEventOption
} from '../../utils/template-helpers';

export const prerender = false;

export { normalizeGuestNameKey };

const BASE_GUEST_COLS = 'id, guest_name, phone, opened_at, last_opened_at, open_count, created_at';
const EVENT_GUEST_COLS = `${BASE_GUEST_COLS}, event_group`;
const FULL_GUEST_COLS = `${EVENT_GUEST_COLS}, sent_at`;

async function loadWeddingEventOptions(
  adminSupabase: SupabaseClient<any>,
  weddingId: string
): Promise<GuestEventOption[]> {
  const [{ data: settingsRow }, { data: eventRows }] = await Promise.all([
    adminSupabase
      .from('invitation_settings')
      .select('theme_config')
      .eq('wedding_id', weddingId)
      .maybeSingle(),
    adminSupabase
      .from('wedding_events')
      .select('event_name, start_time, end_time')
      .eq('wedding_id', weddingId)
      .order('sort_order', { ascending: true })
  ]);
  const content = (settingsRow as any)?.theme_config?.content || {};
  const sessionLabels = getEventSessionLabels(content, eventRows?.length || 0);
  return buildGuestEventOptions(eventRows || [], sessionLabels);
}

async function fetchExistingGuestRows(adminSupabase: SupabaseClient<any>, weddingId: string) {
  return fetchAllRows<{ id: string; guest_name: string }>(
    (from, to) =>
      adminSupabase
        .from('sent_invitations')
        .select('id, guest_name')
        .eq('wedding_id', weddingId)
        .range(from, to),
    1000,
    20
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

function stripOptionalKeys<T extends Record<string, any>>(rows: T[], keys: string[]): T[] {
  return rows.map((row) => {
    const copy = { ...row };
    for (const key of keys) delete copy[key];
    return copy;
  });
}

async function runGuestWriteWithFallbacks(
  exec: (cols: string, stripKeys: string[]) => Promise<{ data: any; error: any }>,
  hasNonDefaultGroup: boolean
): Promise<{ data: any; error: any }> {
  let result = await exec(FULL_GUEST_COLS, []);
  if (result.error && isMissingColumnError(result.error, ['sent_at', 'guest_name_key'])) {
    result = await exec(EVENT_GUEST_COLS, ['guest_name_key', 'sent_at']);
  }
  if (result.error && isMissingColumnError(result.error, ['event_group'])) {
    if (hasNonDefaultGroup) {
      return {
        data: null,
        error: new Error('Kolom event_group belum tersedia di database. Jalankan migrasi SQL terlebih dahulu.')
      };
    }
    const retry = await exec(BASE_GUEST_COLS, ['guest_name_key', 'sent_at', 'event_group']);
    if (!retry.error && retry.data) {
      retry.data = Array.isArray(retry.data)
        ? retry.data.map((row: any) => ({ ...row, event_group: 'event_a' }))
        : { ...retry.data, event_group: 'event_a' };
    }
    return retry;
  }
  return result;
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
    const eventOptions = await loadWeddingEventOptions(adminSupabase, weddingId);

    if (Array.isArray(guests) && guests.length > 0) {
      const validGuests = guests.filter((g: any) => g && g.name && String(g.name).trim());
      if (validGuests.length === 0) {
        return jsonResponse({ error: 'Tidak ada data tamu valid untuk diimpor.' }, 400);
      }

      const uniqueGuests: Array<{ name: string; key: string; phone: string | null; eventGroup: string }> = [];
      let skippedDuplicates = 0;

      for (const g of validGuests) {
        const cleanName = normalizeGuestDisplayName(g.name);
        const key = normalizeGuestNameKey(cleanName);
        if (!key || existingKeys.has(key)) {
          skippedDuplicates += 1;
          continue;
        }
        existingKeys.add(key);
        const normalizedPhone = normalizeIndonesianPhone(g.phone);
        uniqueGuests.push({
          name: cleanName,
          key,
          phone: normalizedPhone || null,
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

      const allPastViews = await fetchAllRows<any>(
        (from, to) =>
          adminSupabase
            .from('invitation_views')
            .select('guest_name, created_at')
            .eq('wedding_id', weddingId)
            .not('guest_name', 'is', null)
            .order('created_at', { ascending: true })
            .range(from, to),
        1000,
        10
      );

      const pastViewsMap = new Map<string, { first: string; last: string; count: number }>();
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

      const recordsToInsert = uniqueGuests.map((g) => {
        const past = pastViewsMap.get(g.key);
        return {
          wedding_id: weddingId,
          guest_name: g.name,
          guest_name_key: g.key,
          phone: g.phone,
          event_group: g.eventGroup,
          opened_at: past ? past.first : null,
          last_opened_at: past ? past.last : null,
          open_count: past ? past.count : 0
        };
      });

      const hasNonDefault = uniqueGuests.some((g) => g.eventGroup !== 'event_a');
      const { data, error } = await runGuestWriteWithFallbacks(
        (cols, stripKeys) =>
          adminSupabase
            .from('sent_invitations')
            .insert(stripOptionalKeys(recordsToInsert, stripKeys))
            .select(cols) as any,
        hasNonDefault
      );

      if (error) {
        if (error.message?.includes('event_group')) return jsonResponse({ error: error.message }, 400);
        throw error;
      }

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

    const resolvedEventGroup = normalizeEventGroup(eventGroup, eventOptions);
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

    const normalizedPhone = normalizeIndonesianPhone(phone);
    const insertPayload = {
      wedding_id: weddingId,
      guest_name: cleanName,
      guest_name_key: guestKey,
      phone: normalizedPhone || null,
      event_group: resolvedEventGroup,
      opened_at: openedAt,
      last_opened_at: lastOpenedAt,
      open_count: openCount
    };

    const { data, error } = await runGuestWriteWithFallbacks(
      (cols, stripKeys) =>
        adminSupabase
          .from('sent_invitations')
          .insert(stripOptionalKeys([insertPayload], stripKeys)[0])
          .select(cols)
          .single() as any,
      resolvedEventGroup !== 'event_a'
    );

    if (error) {
      if (error.message?.includes('event_group')) return jsonResponse({ error: error.message }, 400);
      throw error;
    }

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

const GUEST_ID_BATCH_SIZE = 100;

async function verifyGuestRowIdsAccess(
  adminSupabase: SupabaseClient<any>,
  session: NonNullable<Awaited<ReturnType<typeof getSessionFromCookies>>>,
  targetIds: string[],
  expectedWeddingId?: string
): Promise<{ errorResponse: Response | null; verifiedIds: string[] }> {
  const verifiedIds: string[] = [];
  const weddingIds = new Set<string>();

  // Chunk .in() filters to avoid PostgREST URL length limits on large bulk selections.
  for (let i = 0; i < targetIds.length; i += GUEST_ID_BATCH_SIZE) {
    const chunk = targetIds.slice(i, i + GUEST_ID_BATCH_SIZE);
    let query = adminSupabase
      .from('sent_invitations')
      .select('id, wedding_id')
      .in('id', chunk);
    if (expectedWeddingId) {
      query = query.eq('wedding_id', expectedWeddingId);
    }
    const { data: rows, error } = await query;
    if (error) throw error;
    for (const row of rows || []) {
      verifiedIds.push(String((row as any).id));
      if ((row as any).wedding_id) weddingIds.add(String((row as any).wedding_id));
    }
  }

  if (verifiedIds.length === 0) {
    return { errorResponse: jsonResponse({ error: 'Tamu tidak ditemukan.' }, 404), verifiedIds: [] };
  }

  if (session.role !== 'admin') {
    for (const wid of weddingIds) {
      if (!(await hasWeddingWriteAccess(adminSupabase, session, wid))) {
        return { errorResponse: jsonResponse({ error: 'Forbidden: Anda tidak memiliki akses ke data tamu ini.' }, 403), verifiedIds: [] };
      }
    }
  }

  return { errorResponse: null, verifiedIds };
}

export const PATCH: APIRoute = async ({ request, cookies, locals }) => {
  try {
    const session = locals.session || await getSessionFromCookies(cookies);
    if (!session) {
      return jsonResponse({ error: 'Unauthorized: Sesi tidak valid atau telah berakhir.' }, 401);
    }

    const payload = await request.json();
    const { action, id, ids, weddingId, name, phone, eventGroup } = payload;
    const adminSupabase = await getSupabaseAdmin(locals.runtime?.env);

    // 1. Mark one or more guests as sent (records sent_at once, never blocks if column not migrated yet)
    if (action === 'mark_sent') {
      const targetIds = Array.isArray(ids) ? ids.filter(Boolean) : (id ? [id] : []);
      if (targetIds.length === 0) {
        return jsonResponse({ error: 'id or ids required' }, 400);
      }
      const { errorResponse, verifiedIds } = await verifyGuestRowIdsAccess(adminSupabase, session, targetIds);
      if (errorResponse) return errorResponse;

      const nowIso = new Date().toISOString();
      const updatedRows: any[] = [];
      for (let i = 0; i < verifiedIds.length; i += GUEST_ID_BATCH_SIZE) {
        const chunk = verifiedIds.slice(i, i + GUEST_ID_BATCH_SIZE);
        const { data: chunkRows, error: sentErr } = await adminSupabase
          .from('sent_invitations')
          .update({ sent_at: nowIso })
          .in('id', chunk)
          .is('sent_at', null)
          .select('id, sent_at');

        if (sentErr && isMissingColumnError(sentErr, ['sent_at'])) {
          return jsonResponse({ success: true, items: [], schemaSkipped: true });
        }
        if (sentErr) throw sentErr;
        if (chunkRows?.length) updatedRows.push(...chunkRows);
      }
      return jsonResponse({ success: true, items: updatedRows, sentAt: nowIso });
    }

    // 2. Bulk session update for selected guests
    if (action === 'bulk_event' || (Array.isArray(ids) && ids.length > 0)) {
      const targetIds = Array.isArray(ids) ? ids.filter(Boolean) : [];
      if (!weddingId || targetIds.length === 0) {
        return jsonResponse({ error: 'weddingId and ids are required' }, 400);
      }
      if (!(await hasWeddingWriteAccess(adminSupabase, session, weddingId))) {
        return jsonResponse({ error: 'Forbidden: Anda tidak memiliki akses ke data tamu ini.' }, 403);
      }
      const eventOptions = await loadWeddingEventOptions(adminSupabase, weddingId);
      const resolvedEventGroup = normalizeEventGroup(eventGroup, eventOptions);
      const updatedItems: any[] = [];
      for (let i = 0; i < targetIds.length; i += GUEST_ID_BATCH_SIZE) {
        const chunk = targetIds.slice(i, i + GUEST_ID_BATCH_SIZE);
        const { data, error } = await runGuestWriteWithFallbacks(
          (cols, stripKeys) => {
            if (stripKeys.includes('event_group')) {
              return Promise.resolve({
                data: null,
                error: { code: '42703', message: 'column event_group does not exist' }
              });
            }
            return adminSupabase
              .from('sent_invitations')
              .update({ event_group: resolvedEventGroup })
              .eq('wedding_id', weddingId)
              .in('id', chunk)
              .select(cols) as any;
          },
          resolvedEventGroup !== 'event_a'
        );
        if (error) {
          if (error.message?.includes('event_group')) return jsonResponse({ error: error.message }, 400);
          throw error;
        }
        if (Array.isArray(data)) updatedItems.push(...data);
      }
      return jsonResponse({
        success: true,
        message: `${updatedItems.length} tamu berhasil dipindahkan sesinya.`,
        items: updatedItems
      });
    }

    // 3. Single guest update
    if (!id) {
      return jsonResponse({ error: 'id is required' }, 400);
    }

    const cleanName = normalizeGuestDisplayName(name);
    if (!cleanName) {
      return jsonResponse({ error: 'Nama tamu tidak boleh kosong.' }, 400);
    }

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

    const [existingRows, eventOptions] = await Promise.all([
      fetchExistingGuestRows(adminSupabase, guestRecord.wedding_id),
      loadWeddingEventOptions(adminSupabase, guestRecord.wedding_id)
    ]);
    const otherKeys = buildGuestKeySet(existingRows, guestRecord.id);
    const guestKey = normalizeGuestNameKey(cleanName);
    if (otherKeys.has(guestKey)) {
      return jsonResponse(
        { error: `Nama tamu "${cleanName}" sudah terdaftar dalam daftar.`, duplicate: true },
        409
      );
    }

    const resolvedEventGroup = normalizeEventGroup(eventGroup, eventOptions);
    const normalizedPhone = normalizeIndonesianPhone(phone);
    const updatePayload = {
      guest_name: cleanName,
      guest_name_key: guestKey,
      phone: normalizedPhone || null,
      event_group: resolvedEventGroup
    };

    const { data, error } = await runGuestWriteWithFallbacks(
      (cols, stripKeys) =>
        adminSupabase
          .from('sent_invitations')
          .update(stripOptionalKeys([updatePayload], stripKeys)[0])
          .eq('id', id)
          .select(cols)
          .single() as any,
      resolvedEventGroup !== 'event_a'
    );

    if (error) {
      if (error.message?.includes('event_group')) return jsonResponse({ error: error.message }, 400);
      throw error;
    }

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
    const { id, ids, weddingId } = payload;
    const rawIds = Array.isArray(ids) ? ids : (id ? [id] : []);
    const targetIds = Array.from(new Set(rawIds.map((v: any) => String(v || '').trim()).filter(Boolean)));

    if (targetIds.length === 0) {
      return jsonResponse({ error: 'id or ids is required' }, 400);
    }

    const adminSupabase = await getSupabaseAdmin(locals.runtime?.env);
    if (weddingId && session.role !== 'admin') {
      const isAuthorized = await hasWeddingWriteAccess(adminSupabase, session, weddingId);
      if (!isAuthorized) {
        return jsonResponse({ error: 'Forbidden: Anda tidak memiliki akses untuk menghapus data ini.' }, 403);
      }
    }

    const { errorResponse, verifiedIds } = await verifyGuestRowIdsAccess(
      adminSupabase,
      session,
      targetIds,
      weddingId ? String(weddingId) : undefined
    );
    if (errorResponse) return errorResponse;

    for (let i = 0; i < verifiedIds.length; i += GUEST_ID_BATCH_SIZE) {
      const chunk = verifiedIds.slice(i, i + GUEST_ID_BATCH_SIZE);
      let delQuery = adminSupabase
        .from('sent_invitations')
        .delete()
        .in('id', chunk);
      if (weddingId) {
        delQuery = delQuery.eq('wedding_id', String(weddingId));
      }
      const { error } = await delQuery;
      if (error) throw error;
    }

    return jsonResponse({
      success: true,
      message: verifiedIds.length > 1
        ? `${verifiedIds.length} data tamu berhasil dihapus.`
        : 'Guest deleted successfully',
      deletedCount: verifiedIds.length,
      deletedIds: verifiedIds
    });
  } catch (error: any) {
    console.error('Guests API DELETE error:', error);
    return jsonResponse({ error: error.message || 'Failed to delete guest' }, 500);
  }
};
