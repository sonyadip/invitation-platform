import type { APIRoute } from 'astro';
import { supabase } from '../../lib/supabase';
import { getSupabaseAdmin, hasWeddingWriteAccess } from '../../lib/supabase-admin';
import { findRegisteredGuestByName } from '../../services/invitation';
import { jsonResponse } from '../../utils/http';
import { getConfiguredRsvpMaxGuests, isMissingColumnError } from '../../utils/template-helpers';
import { validateRSVPInput } from '../../utils/security';
import { getSessionFromCookies } from '../../utils/session';
import { logActivity } from '../../services/activity-log';
import { isNonLiveInvitationId } from '../../services/invitation-preview';

export const prerender = false;

export const POST: APIRoute = async ({ request, cookies, locals }) => {
  try {
    const payload = await request.json();
    const { weddingId, name, attendance, count, message } = payload;

    if (!weddingId) {
      return jsonResponse({ error: 'Wedding ID (weddingId) is required.' }, 400);
    }

    const normalizedMessage = message ? String(message).trim().slice(0, 500) : '';

    if (typeof weddingId === 'string' && isNonLiveInvitationId(weddingId)) {
      const validated = validateRSVPInput(name, attendance, count);
      const mockItem = {
        id: `wish-preview-${Date.now()}`,
        wedding_id: weddingId,
        guest_name: validated.name,
        attendance_status: validated.status,
        guest_count: validated.count,
        message: normalizedMessage,
        created_at: new Date().toISOString()
      };
      return jsonResponse({
        success: true,
        message: 'RSVP confirmation submitted successfully.',
        item: mockItem
      });
    }

    let settings: any = null;
    let settingsError: any = null;

    const [weddingRes, fullSettingsRes] = await Promise.all([
      supabase
        .from('weddings')
        .select('id, deleted_at')
        .eq('id', weddingId)
        .maybeSingle(),
      supabase
        .from('invitation_settings')
        .select('rsvp_enabled, expiration_date, maintenance_mode, private_guest_only, double_event_enabled, theme_config')
        .eq('wedding_id', weddingId)
        .maybeSingle() as any
    ]);

    if (!weddingRes.error && (!weddingRes.data || weddingRes.data.deleted_at)) {
      return jsonResponse({ error: 'Invitation not found or has been removed.' }, 404);
    }

    if (fullSettingsRes.error && isMissingColumnError(fullSettingsRes.error, ['private_guest_only', 'double_event_enabled'])) {
      const fallbackRes = await (supabase
        .from('invitation_settings')
        .select('rsvp_enabled, expiration_date, maintenance_mode, theme_config')
        .eq('wedding_id', weddingId)
        .maybeSingle() as any);
      settings = fallbackRes.data;
      settingsError = fallbackRes.error;
    } else {
      settings = fullSettingsRes.data;
      settingsError = fullSettingsRes.error;
    }

    if (settingsError || !settings) {
      console.error('[RSVP API] settings lookup failed', { weddingId, settingsError });
      return jsonResponse({ error: 'Invitation settings not found or invalid.' }, 404);
    }

    if (!settings.rsvp_enabled) {
      return jsonResponse({ error: 'RSVP confirmation for this invitation has been closed by admin.' }, 403);
    }

    if (settings.expiration_date && new Date(settings.expiration_date) < new Date()) {
      return jsonResponse({ error: 'The online invitation has expired. RSVP submission is closed.' }, 403);
    }

    const configuredMaxGuests = getConfiguredRsvpMaxGuests(settings.theme_config?.content);
    let validated: ReturnType<typeof validateRSVPInput>;
    try {
      validated = validateRSVPInput(name, attendance, count, configuredMaxGuests ?? 50);
    } catch (validationErr: any) {
      return jsonResponse({ error: validationErr?.message || 'Invalid RSVP input.' }, 400);
    }

    let isAuthorizedSession = false;
    if (settings.private_guest_only || settings.maintenance_mode) {
      const session = locals.session || await getSessionFromCookies(cookies);
      isAuthorizedSession = session
        ? await hasWeddingWriteAccess(await getSupabaseAdmin(locals.runtime?.env), session, weddingId)
        : false;
    }

    if (settings.maintenance_mode && !isAuthorizedSession) {
      return jsonResponse({ error: 'Undangan sedang dalam pemeliharaan. RSVP sementara ditutup.' }, 403);
    }

    let matchedGuest: { id: string; guest_name: string; event_group: string } | null = null;
    if (settings.private_guest_only || settings.double_event_enabled) {
      const rawLookupName = String(name || '').trim().slice(0, 255);
      matchedGuest = await findRegisteredGuestByName(weddingId, rawLookupName || validated.name, locals.runtime?.env);
      if (!matchedGuest && typeof payload.invitedGuest === 'string' && payload.invitedGuest.trim()) {
        matchedGuest = await findRegisteredGuestByName(weddingId, payload.invitedGuest, locals.runtime?.env);
      }
    }

    if (settings.private_guest_only && !isAuthorizedSession && !matchedGuest) {
      return jsonResponse(
        { error: 'Undangan ini bersifat privat. Hanya tamu terdaftar yang dapat mengirim konfirmasi.' },
        403
      );
    }

    const resolvedEventGroup = settings.double_event_enabled
      ? (matchedGuest?.event_group || 'event_a')
      : null;

    const baseInsertPayload = {
      wedding_id: weddingId,
      guest_name: validated.name,
      attendance_status: validated.status,
      guest_count: validated.count,
      message: normalizedMessage
    };

    const insertPayload = resolvedEventGroup
      ? { ...baseInsertPayload, event_group: resolvedEventGroup }
      : baseInsertPayload;

    let { data: insertedRSVP, error: insertError } = await (supabase
      .from('rsvps')
      .insert(insertPayload as any)
      .select('*')
      .single() as any);

    if (insertError && resolvedEventGroup && isMissingColumnError(insertError, ['event_group'])) {
      ({ data: insertedRSVP, error: insertError } = await (supabase
        .from('rsvps')
        .insert(baseInsertPayload as any)
        .select('*')
        .single() as any));
    }

    if (insertError) {
      console.error('[RSVP API] insert failed', { weddingId, insertError });
      throw insertError;
    }

    const statusText = validated.status === 'attending' ? 'Attending' : (validated.status === 'tentative' ? 'Tentative' : 'Declined');
    const logPromise = logActivity({
      wedding_id: weddingId,
      actor_type: 'guest',
      actor_name: validated.name,
      action: 'rsvp.submit',
      entity_type: 'rsvp',
      entity_id: insertedRSVP.id,
      description: `Guest '${validated.name}' submitted RSVP confirmation (${statusText} - ${validated.count} pax).` + (normalizedMessage ? ` Message: "${normalizedMessage.slice(0, 80)}"` : ''),
      metadata: {
        guest_name: validated.name,
        attendance_status: validated.status,
        guest_count: validated.count,
        has_message: Boolean(normalizedMessage),
        ...(matchedGuest && matchedGuest.guest_name !== validated.name
          ? { matched_guest_name: matchedGuest.guest_name }
          : {})
      }
    }, locals.runtime?.env);

    if (locals.runtime?.waitUntil) {
      locals.runtime.waitUntil(logPromise);
    } else {
      await logPromise;
    }

    return jsonResponse({
      success: true,
      message: 'RSVP confirmation submitted successfully.',
      item: insertedRSVP
    });

  } catch (error: any) {
    console.error('RSVP submission api error:', error);
    return jsonResponse({ error: error.message || 'Failed to process RSVP confirmation.' }, 500);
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
      return jsonResponse({ error: 'id is required.' }, 400);
    }

    const adminSupabase = await getSupabaseAdmin(locals.runtime?.env);

    const { data: rsvpRecord } = await adminSupabase
      .from('rsvps')
      .select('id, wedding_id, guest_name')
      .eq('id', id)
      .maybeSingle();

    if (!rsvpRecord) {
      return jsonResponse({ error: 'Data RSVP tidak ditemukan.' }, 404);
    }

    if (session.role !== 'admin') {
      if (!(await hasWeddingWriteAccess(adminSupabase, session, rsvpRecord.wedding_id))) {
        return jsonResponse({ error: 'Forbidden: Anda tidak memiliki akses untuk menghapus RSVP ini.' }, 403);
      }
    }

    const { error } = await adminSupabase
      .from('rsvps')
      .delete()
      .eq('id', id);

    if (error) throw error;

    await logActivity({
      wedding_id: rsvpRecord?.wedding_id || session.weddingId || null,
      slug: session.role === 'client' ? (session.slug || null) : null,
      actor_type: session.role === 'admin' ? 'admin' : 'client',
      actor_name: session.role === 'admin' ? 'Admin' : `Client (${session.slug || 'Unknown'})`,
      action: 'rsvp.delete',
      entity_type: 'rsvp',
      entity_id: id,
      description: `RSVP from guest '${rsvpRecord?.guest_name || id}' deleted by ${session.role === 'admin' ? 'admin' : 'client'}.`
    }, locals.runtime?.env);

    return jsonResponse({
      success: true,
      message: 'RSVP entry deleted successfully.'
    });
  } catch (error: any) {
    console.error('RSVP delete API error:', error);
    return jsonResponse({ error: error.message || 'Failed to delete RSVP entry.' }, 500);
  }
};
