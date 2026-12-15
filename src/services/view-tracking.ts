import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseAdmin } from '../lib/supabase-admin';
import type { InvitationSettings, WeddingStatus } from '../types';
import { hashPasswordSHA256 } from '../utils/security';
import { isLiveTrackingEnvironment, isPreviewBotUserAgent } from '../utils/analytics';
import { buildGuestLookupKeys, isMissingColumnError } from '../utils/template-helpers';

interface TrackInvitationViewInput {
  weddingId: string;
  clientIp: string;
  userAgent: string;
  guestName?: string | null;
  deviceType?: 'mobile' | 'tablet' | 'desktop' | null;
  os?: string | null;
  browser?: string | null;
  city?: string | null;
  country?: string | null;
  referrer?: string | null;
  hostname?: string | null;
  runtimeEnv?: Record<string, string | undefined>;
  now?: Date;
}

interface SyncGuestReadReceiptInput {
  weddingId: string;
  guestName: string;
  now?: Date;
  runtimeEnv?: Record<string, string | undefined>;
  adminSupabase?: SupabaseClient<any>;
  onlyIfUnopened?: boolean;
}

function normalizeGuestLookupName(rawGuestName: string): string {
  return rawGuestName.replace(/^[+_]+|[+_]+$/g, '').trim();
}

function escapeIlikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

export function shouldTrackInvitationView(
  settings: InvitationSettings,
  status: WeddingStatus,
  isMaintenance: boolean,
  isPasswordLocked: boolean,
  urlOrHostname?: URL | string,
  isExpired = false,
  userAgent?: string | null
): boolean {
  const isLive = isLiveTrackingEnvironment(
    typeof urlOrHostname === 'string'
      ? urlOrHostname
      : urlOrHostname?.hostname
  );

  return (
    isLive &&
    !isPreviewBotUserAgent(userAgent) &&
    Boolean(settings.view_counter_enabled) &&
    !isMaintenance &&
    !isExpired &&
    !isPasswordLocked &&
    status === 'published'
  );
}

async function upsertInvitationView(
  adminSupabase: SupabaseClient<any>,
  {
    weddingId,
    ipHash,
    userAgent,
    guestName,
    deviceType,
    os,
    browser,
    city,
    country,
    referrer,
    now
  }: {
    weddingId: string;
    ipHash: string;
    userAgent: string;
    guestName?: string | null;
    deviceType?: 'mobile' | 'tablet' | 'desktop' | null;
    os?: string | null;
    browser?: string | null;
    city?: string | null;
    country?: string | null;
    referrer?: string | null;
    now: Date;
  }
): Promise<void> {
  const { data: viewExists } = await adminSupabase
    .from('invitation_views')
    .select('id, device_type, browser, guest_name')
    .eq('wedding_id', weddingId)
    .eq('ip_hash', ipHash)
    .maybeSingle();

  if (!viewExists) {
    const { error: insertError } = await adminSupabase
      .from('invitation_views')
      .insert({
        wedding_id: weddingId,
        ip_hash: ipHash,
        user_agent: userAgent,
        guest_name: guestName || null,
        device_type: deviceType || null,
        os: os || null,
        browser: browser || null,
        city: city || null,
        country: country || null,
        referrer: referrer || null
      });

    if (insertError) {
      await adminSupabase.from('invitation_views').insert({
        wedding_id: weddingId,
        ip_hash: ipHash,
        user_agent: userAgent
      });
    }
    return;
  }

  await adminSupabase
    .from('invitation_views')
    .update({
      guest_name: guestName || viewExists.guest_name || null,
      user_agent: userAgent,
      device_type: deviceType || viewExists.device_type || null,
      os: os || null,
      browser: browser || viewExists.browser || null,
      city: city || null,
      country: country || null,
      referrer: referrer || null,
      created_at: now.toISOString()
    })
    .eq('id', viewExists.id);
}

/**
 * Updates `sent_invitations` read receipt fields for a personalized guest link.
 */
export async function syncGuestReadReceipt({
  weddingId,
  guestName,
  now = new Date(),
  runtimeEnv,
  adminSupabase,
  onlyIfUnopened = false
}: SyncGuestReadReceiptInput): Promise<void> {
  try {
    const cleanGuestName = normalizeGuestLookupName(guestName).replace(/\s+/g, ' ');
    const lookupKeys = buildGuestLookupKeys(cleanGuestName);
    const targetKey = lookupKeys[0];
    if (!cleanGuestName || !targetKey) return;

    const supabase = adminSupabase || (await getSupabaseAdmin(runtimeEnv));
    const escapedGuestName = escapeIlikePattern(cleanGuestName);
    const nowIso = now.toISOString();

    let guest: any = null;
    const keyRes = await supabase
      .from('sent_invitations')
      .select('id, guest_name, guest_name_key, open_count, opened_at')
      .eq('wedding_id', weddingId)
      .in('guest_name_key', lookupKeys)
      .limit(2);

    if (!keyRes.error && keyRes.data && keyRes.data.length > 0) {
      guest = keyRes.data.find((row: any) => row.guest_name_key === targetKey) || keyRes.data[0];
    } else if (!keyRes.error || isMissingColumnError(keyRes.error, ['guest_name_key'])) {
      const { data: ilikeGuests, error: lookupError } = await supabase
        .from('sent_invitations')
        .select('id, guest_name, open_count, opened_at')
        .eq('wedding_id', weddingId)
        .ilike('guest_name', escapedGuestName)
        .limit(1);

      if (!lookupError && ilikeGuests && ilikeGuests.length > 0) {
        guest = ilikeGuests[0];
      }
    }

    if (!guest) {
      return;
    }

    if (onlyIfUnopened) {
      if (guest.opened_at) return;
      const { error: backfillError } = await supabase
        .from('sent_invitations')
        .update({
          opened_at: nowIso,
          last_opened_at: nowIso,
          open_count: 1
        })
        .eq('id', guest.id)
        .is('opened_at', null);

      if (backfillError) {
        console.warn('Backfill guest opened status notice:', backfillError.message);
      }
      return;
    }

    const currentCount = Number(guest.open_count || 0);
    const updatePayload: Record<string, any> = {
      open_count: currentCount + 1,
      last_opened_at: nowIso
    };

    if (!guest.opened_at) {
      updatePayload.opened_at = nowIso;
    }

    const { error: updateError } = await supabase
      .from('sent_invitations')
      .update(updatePayload)
      .eq('id', guest.id);

    if (updateError) {
      console.warn('Update guest opened status notice:', updateError.message);
    }
  } catch (e: any) {
    console.warn('Read receipt process skipped:', e?.message || e);
  }
}

export async function trackInvitationView({
  weddingId,
  clientIp,
  userAgent,
  guestName,
  deviceType,
  os,
  browser,
  city,
  country,
  referrer,
  hostname,
  runtimeEnv,
  now = new Date()
}: TrackInvitationViewInput): Promise<void> {
  try {
    if (!isLiveTrackingEnvironment(hostname) || isPreviewBotUserAgent(userAgent)) {
      return;
    }
    const todayStr = now.toISOString().slice(0, 10);
    const guestKey = (guestName || '').trim().toLowerCase();
    const ipHash = await hashPasswordSHA256(`${clientIp}_${guestKey || 'public'}_${weddingId}_${todayStr}`);

    const adminSupabase = await getSupabaseAdmin(runtimeEnv);
    const trimmedGuest = typeof guestName === 'string' ? guestName.trim() : '';

    // Run page-view write and read-receipt sync in parallel so read receipts do not stall behind view writes.
    await Promise.all([
      upsertInvitationView(adminSupabase, {
        weddingId,
        ipHash,
        userAgent,
        guestName,
        deviceType,
        os,
        browser,
        city,
        country,
        referrer,
        now
      }),
      trimmedGuest
        ? syncGuestReadReceipt({
            weddingId,
            guestName: trimmedGuest,
            now,
            runtimeEnv,
            adminSupabase
          })
        : Promise.resolve()
    ]);
  } catch (err) {
    console.error('View tracking aggregation error:', err);
  }
}
