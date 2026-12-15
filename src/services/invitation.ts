import { fetchAllRows, supabase } from '../lib/supabase';
import { getSupabaseAdmin } from '../lib/supabase-admin';
import type { FullInvitationData, GuestEventGroup, LoveStoryItem, SlugAliasConfig } from '../types';
import {
  buildGuestEventOptions,
  buildGuestLookupKeys,
  decodeHtmlEntities,
  getEventSessionLabels,
  isMissingColumnError,
  normalizeEventGroup,
  normalizeGuestNameKey
} from '../utils/template-helpers';
import { transformMediaUrls } from '../utils/cdn';

const SLUG_PATTERN = /^[a-z0-9-]+$/;

export interface GetInvitationOptions {
  guestName?: string | null;
  runtimeEnv?: Record<string, string | undefined>;
  previewBotOnly?: boolean;
}

/**
 * Looks up a guest row in `sent_invitations` using normalized whitespace/case matching.
 */
export async function findRegisteredGuestByName(
  weddingId: string,
  rawGuestName: string | null | undefined,
  runtimeEnv?: Record<string, string | undefined>
): Promise<{ id: string; guest_name: string; event_group: GuestEventGroup } | null> {
  const candidateKeys = buildGuestLookupKeys(rawGuestName);
  const targetKey = candidateKeys[0];
  if (!targetKey) return null;

  const adminSupabase = await getSupabaseAdmin(runtimeEnv);
  const singleSpaceName = String(rawGuestName || '').trim().replace(/\s+/g, ' ');
  const escaped = singleSpaceName.replace(/[\\%_]/g, '\\$&');

  let supportsNameKey = true;
  const keyMatchRes = await adminSupabase
    .from('sent_invitations')
    .select('id, guest_name, guest_name_key, event_group')
    .eq('wedding_id', weddingId)
    .in('guest_name_key', candidateKeys)
    .limit(2);

  if (keyMatchRes.error) {
    if (isMissingColumnError(keyMatchRes.error, ['guest_name_key', 'event_group'])) {
      supportsNameKey = false;
    }
  } else if (keyMatchRes.data && keyMatchRes.data.length > 0) {
    const picked =
      keyMatchRes.data.find((row: any) => row.guest_name_key === targetKey) ||
      keyMatchRes.data[0];
    return {
      id: (picked as any).id,
      guest_name: (picked as any).guest_name,
      event_group: normalizeEventGroup((picked as any).event_group)
    };
  }

  const querySingle = async (withEventGroup: boolean) => {
    const cols = withEventGroup ? 'id, guest_name, event_group' : 'id, guest_name';
    return adminSupabase
      .from('sent_invitations')
      .select(cols)
      .eq('wedding_id', weddingId)
      .ilike('guest_name', escaped)
      .limit(1)
      .maybeSingle();
  };

  let supportsEventGroup = true;
  let { data, error } = await querySingle(true);
  if (error && isMissingColumnError(error, ['event_group'])) {
    supportsEventGroup = false;
    const retry = await querySingle(false);
    data = retry.data;
    error = retry.error;
  }

  if (data) {
    if (supportsNameKey) {
      void adminSupabase
        .from('sent_invitations')
        .update({ guest_name_key: normalizeGuestNameKey((data as any).guest_name) || targetKey })
        .eq('id', (data as any).id)
        .is('guest_name_key', null);
    }
    return {
      id: (data as any).id,
      guest_name: (data as any).guest_name,
      event_group: normalizeEventGroup((data as any).event_group)
    };
  }

  // Fallback only for unbackfilled rows (`guest_name_key IS NULL`) or pre-migration schemas.
  const fallbackRows = await fetchAllRows<any>(
    (from, to) => {
      let q = adminSupabase
        .from('sent_invitations')
        .select(supportsEventGroup ? 'id, guest_name, event_group' : 'id, guest_name')
        .eq('wedding_id', weddingId);
      if (supportsNameKey) {
        q = q.is('guest_name_key', null);
      }
      return q.range(from, to);
    },
    1000,
    supportsNameKey ? 1 : 5
  );

  const matched =
    fallbackRows.find((row: any) => normalizeGuestNameKey(row.guest_name) === targetKey) ||
    fallbackRows.find((row: any) => candidateKeys.includes(normalizeGuestNameKey(row.guest_name)));
  if (!matched) return null;

  if (supportsNameKey) {
    void adminSupabase
      .from('sent_invitations')
      .update({ guest_name_key: normalizeGuestNameKey(matched.guest_name) || targetKey })
      .eq('id', matched.id);
  }

  return {
    id: matched.id,
    guest_name: matched.guest_name,
    event_group: normalizeEventGroup(matched.event_group)
  };
}

function parseLoveStory(story: unknown): LoveStoryItem[] {
  if (!story) return [];

  if (typeof story === 'string') {
    try {
      const parsed = JSON.parse(story);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  return Array.isArray(story) ? story as LoveStoryItem[] : [];
}

async function findWeddingBySlugAlias(aliasSlug: string) {
  if (!SLUG_PATTERN.test(aliasSlug)) return null;

  const { data: aliasRows, error: aliasError } = await supabase
    .from('invitation_settings')
    .select('wedding_id, theme_config')
    .not(`theme_config->content->slugAliases->${aliasSlug}`, 'is', null)
    .limit(5);

  if (aliasError || !aliasRows?.length) return null;

  const candidateIds = aliasRows.map((row: any) => row.wedding_id).filter(Boolean);
  if (!candidateIds.length) return null;

  const { data: wedding, error: weddingError } = await supabase
    .from('weddings')
    .select('*')
    .in('id', candidateIds)
    .is('deleted_at', null)
    .limit(1)
    .maybeSingle();

  if (weddingError || !wedding) return null;

  const matchedRow = aliasRows.find((row: any) => row.wedding_id === wedding.id);
  const aliasConfig = (matchedRow as any)?.theme_config?.content?.slugAliases?.[aliasSlug] as SlugAliasConfig | undefined;
  return { wedding, aliasConfig };
}

/**
 * Resolves an invitation by either its slug, an alias slug in `slugAliases`, or custom domain.
 * Integrates soft-deleted constraints and fetches settings, events, gallery images,
 * bank accounts, and wishes in parallel for fast query times.
 */
export async function getInvitationByDomainOrSlug(
  identifier: string,
  isDomain: boolean,
  options: GetInvitationOptions = {}
): Promise<FullInvitationData | null> {
  try {
    if (!isDomain && (!identifier || !SLUG_PATTERN.test(identifier))) {
      return null;
    }

    let weddingId: string | null = null;
    let aliasConfig: SlugAliasConfig | undefined;

    if (isDomain) {
      const { data: domainRecord, error: domainError } = await supabase
        .from('custom_domains')
        .select('wedding_id')
        .eq('domain', identifier)
        .eq('status', 'active')
        .maybeSingle();

      if (domainError) {
        throw new Error(`Database error resolving domain "${identifier}": ${domainError.message}`);
      }
      if (!domainRecord) {
        return null;
      }
      weddingId = domainRecord.wedding_id;
    }

    let weddingQuery = supabase
      .from('weddings')
      .select('*')
      .is('deleted_at', null);

    if (weddingId) {
      weddingQuery = weddingQuery.eq('id', weddingId);
    } else {
      weddingQuery = weddingQuery.eq('slug', identifier);
    }

    const { data: primaryWedding, error: weddingError } = await weddingQuery.maybeSingle();

    if (weddingError) {
      throw new Error(`Database error resolving wedding "${identifier}": ${weddingError.message}`);
    }

    let wedding = primaryWedding;
    if (!wedding && !isDomain) {
      const aliasMatch = await findWeddingBySlugAlias(identifier);
      if (aliasMatch) {
        wedding = aliasMatch.wedding;
        aliasConfig = aliasMatch.aliasConfig;
      }
    }

    if (!wedding) {
      return null;
    }

    const skipHeavyPublicExtras = Boolean(options.previewBotOnly);

    const [settingsRes, eventsRes, galleryRes, giftsRes, wishesRes] = await Promise.all([
      supabase
        .from('invitation_settings')
        .select('*')
        .eq('wedding_id', wedding.id)
        .maybeSingle(),
      supabase
        .from('wedding_events')
        .select('*')
        .eq('wedding_id', wedding.id)
        .order('sort_order', { ascending: true }),
      skipHeavyPublicExtras
        ? Promise.resolve({ data: [] as any[], error: null })
        : supabase
            .from('gallery_images')
            .select('*')
            .eq('wedding_id', wedding.id)
            .order('sort_order', { ascending: true }),
      skipHeavyPublicExtras
        ? Promise.resolve({ data: [] as any[], error: null })
        : supabase
            .from('gift_accounts')
            .select('*')
            .eq('wedding_id', wedding.id)
            .order('sort_order', { ascending: true }),
      skipHeavyPublicExtras
        ? Promise.resolve({ data: [] as any[], error: null })
        : supabase
            .from('rsvps')
            .select('id, guest_name, attendance_status, guest_count, message, created_at')
            .eq('wedding_id', wedding.id)
            .not('message', 'is', null)
            .order('created_at', { ascending: false })
            .limit(100)
    ]);

    if (settingsRes.error) {
      throw new Error(`Database error fetching settings for "${identifier}": ${settingsRes.error.message}`);
    }
    if (!settingsRes.data) {
      return null;
    }

    const resolvedWedding = aliasConfig?.weddingDate
      ? { ...wedding, wedding_date: aliasConfig.weddingDate }
      : { ...wedding };

    const rawEvents = eventsRes.data || [];
    const targetEventIndex = (() => {
      if (!aliasConfig || rawEvents.length === 0) return -1;
      const receptionIdx = rawEvents.findIndex((ev: any) => /resepsi|ngunduh/i.test(String(ev.event_name || '')));
      return receptionIdx !== -1 ? receptionIdx : 0;
    })();

    const doubleEventEnabled = Boolean(settingsRes.data?.double_event_enabled);
    const privateGuestOnly = Boolean(settingsRes.data?.private_guest_only);

    const matchedGuest = (doubleEventEnabled || privateGuestOnly) && options.guestName
      ? await findRegisteredGuestByName(wedding.id, options.guestName, options.runtimeEnv)
      : null;

    let resolvedEvents: any[];
    if (aliasConfig) {
      const mappedAliasEvents = rawEvents.map((ev: any, index: number) => {
        const nextDate = aliasConfig.weddingDate
          ? (ev.event_date ? `${aliasConfig.weddingDate.slice(0, 10)}${String(ev.event_date).slice(10)}` : aliasConfig.weddingDate)
          : ev.event_date;
        if (index !== targetEventIndex) {
          return aliasConfig.weddingDate ? { ...ev, event_date: nextDate } : ev;
        }
        return {
          ...ev,
          event_date: aliasConfig.weddingDate || ev.event_date,
          start_time: aliasConfig.startTime || ev.start_time,
          end_time: aliasConfig.endTime || ev.end_time
        };
      });
      // Legacy session alias links (e.g. /rama-bela-siang) must keep rendering a single session card
      // even after Double Event populates multiple rows in wedding_events.
      resolvedEvents = doubleEventEnabled && targetEventIndex >= 0
        ? [mappedAliasEvents[targetEventIndex]]
        : mappedAliasEvents;
    } else if (doubleEventEnabled && rawEvents.length > 0) {
      const sessionLabels = getEventSessionLabels(settingsRes.data?.theme_config?.content, rawEvents.length);
      const eventOptions = buildGuestEventOptions(rawEvents, sessionLabels);
      const targetGroup = normalizeEventGroup(matchedGuest?.event_group, eventOptions);
      const matchedOption = eventOptions.find((opt) => opt.value === targetGroup) || eventOptions[0];
      const groupedEvents = matchedOption.eventIndices
        .map((idx) => rawEvents[idx])
        .filter(Boolean);
      resolvedEvents = groupedEvents.length > 0 ? groupedEvents : [rawEvents[0]];
      if (resolvedEvents[0]?.event_date) {
        resolvedWedding.wedding_date = resolvedEvents[0].event_date;
      }
      if (resolvedEvents[0]?.venue_name) {
        resolvedWedding.venue_name = resolvedEvents[0].venue_name;
      }
      if (resolvedEvents[0]?.venue_address) {
        resolvedWedding.venue_address = resolvedEvents[0].venue_address;
      }
      if (resolvedEvents[0]?.maps_url) {
        resolvedWedding.maps_url = resolvedEvents[0].maps_url;
      }
    } else {
      resolvedEvents = rawEvents;
    }

    return {
      wedding: transformMediaUrls({
        ...resolvedWedding,
        story: parseLoveStory(wedding.story)
      }),
      settings: transformMediaUrls(settingsRes.data),
      events: resolvedEvents,
      gallery: transformMediaUrls(galleryRes.data || []),
      gifts: transformMediaUrls(giftsRes.data || []),
      wishes: (wishesRes.data || []).map((w: any) => ({
        ...w,
        guest_name: decodeHtmlEntities(w.guest_name),
        message: decodeHtmlEntities(w.message)
      })),
      matchedGuest
    };
  } catch (error) {
    console.error('getInvitationByDomainOrSlug critical error:', error);
    throw error;
  }
}
