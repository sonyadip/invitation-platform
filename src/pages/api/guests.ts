import type { APIRoute } from 'astro';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAllRows } from '../../lib/supabase';
import { getSupabaseAdmin, hasWeddingWriteAccess } from '../../lib/supabase-admin';
import { jsonResponse } from '../../utils/http';
import { getSessionFromCookies } from '../../utils/session';

export const prerender = false;

export function normalizeGuestNameKey(name: unknown): string {
  return String(name || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

async function fetchExistingGuestKeys(adminSupabase: SupabaseClient<any>, weddingId: string): Promise<Set<string>> {
  const rows = await fetchAllRows<{ guest_name: string }>(
    (from, to) =>
      adminSupabase
        .from('sent_invitations')
        .select('guest_name')
        .eq('wedding_id', weddingId)
        .range(from, to),
    1000,
    10
  );

  const keys = new Set<string>();
  for (const row of rows) {
    const key = normalizeGuestNameKey(row.guest_name);
    if (key) keys.add(key);
  }
  return keys;
}

export const POST: APIRoute = async ({ request, cookies, locals }) => {
  try {
    const session = locals.session || await getSessionFromCookies(cookies);
    if (!session) {
      return jsonResponse({ error: 'Unauthorized: Sesi tidak valid atau telah berakhir.' }, 401);
    }

    const payload = await request.json();
    const { weddingId, name, phone, guests } = payload;

    if (!weddingId) {
      return jsonResponse({ error: 'weddingId is required' }, 400);
    }

    const adminSupabase = await getSupabaseAdmin(locals.runtime?.env);
    const isAuthorized = await hasWeddingWriteAccess(adminSupabase, session, weddingId);
    if (!isAuthorized) {
      return jsonResponse({ error: 'Forbidden: Anda tidak memiliki akses ke data undangan ini.' }, 403);
    }

    const existingKeys = await fetchExistingGuestKeys(adminSupabase, weddingId);

    if (Array.isArray(guests) && guests.length > 0) {
      const validGuests = guests.filter((g: any) => g && g.name && String(g.name).trim());
      if (validGuests.length === 0) {
        return jsonResponse({ error: 'Tidak ada data tamu valid untuk diimpor.' }, 400);
      }

      const uniqueGuests: Array<{ name: string; phone: string | null }> = [];
      let skippedDuplicates = 0;

      for (const g of validGuests) {
        const cleanName = String(g.name).trim();
        const key = normalizeGuestNameKey(cleanName);
        if (!key || existingKeys.has(key)) {
          skippedDuplicates += 1;
          continue;
        }
        existingKeys.add(key);
        uniqueGuests.push({
          name: cleanName,
          phone: g.phone ? String(g.phone).trim() : null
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
          opened_at: past ? past.first : null,
          last_opened_at: past ? past.last : null,
          open_count: past ? past.count : 0
        };
      });

      const { data, error } = await adminSupabase
        .from('sent_invitations')
        .insert(recordsToInsert)
        .select('id, guest_name, phone, opened_at, last_opened_at, open_count, created_at');

      if (error) throw error;

      const message = skippedDuplicates > 0
        ? `${data.length} tamu berhasil ditambahkan (${skippedDuplicates} nama duplikat dilewati).`
        : `${data.length} tamu berhasil ditambahkan.`;

      return jsonResponse({
        success: true,
        message,
        skippedDuplicates,
        items: data
      });
    }

    if (!name || !String(name).trim()) {
      return jsonResponse({ error: 'Nama tamu (name) diperlukan.' }, 400);
    }

    const cleanName = String(name).trim();
    const guestKey = normalizeGuestNameKey(cleanName);
    if (existingKeys.has(guestKey)) {
      return jsonResponse(
        { error: `Nama tamu "${cleanName}" sudah terdaftar dalam daftar.`, duplicate: true },
        409
      );
    }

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

    const { data, error } = await adminSupabase
      .from('sent_invitations')
      .insert({
        wedding_id: weddingId,
        guest_name: cleanName,
        phone: phone ? String(phone).trim() : null,
        opened_at: openedAt,
        last_opened_at: lastOpenedAt,
        open_count: openCount
      })
      .select('id, guest_name, phone, opened_at, last_opened_at, open_count, created_at')
      .single();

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
