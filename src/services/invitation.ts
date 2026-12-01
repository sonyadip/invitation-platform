import { supabase } from '../lib/supabase';
import type { FullInvitationData, LoveStoryItem, SlugAliasConfig } from '../types';
import { decodeHtmlEntities } from '../utils/template-helpers';
import { transformMediaUrls } from '../utils/cdn';

const SLUG_PATTERN = /^[a-z0-9-]+$/;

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
  isDomain: boolean
): Promise<FullInvitationData | null> {
  try {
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
      supabase
        .from('gallery_images')
        .select('*')
        .eq('wedding_id', wedding.id)
        .order('sort_order', { ascending: true }),
      supabase
        .from('gift_accounts')
        .select('*')
        .eq('wedding_id', wedding.id)
        .order('sort_order', { ascending: true }),
      supabase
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
      : wedding;

    const rawEvents = eventsRes.data || [];
    const targetEventIndex = (() => {
      if (!aliasConfig || rawEvents.length === 0) return -1;
      const receptionIdx = rawEvents.findIndex((ev: any) => /resepsi|ngunduh/i.test(String(ev.event_name || '')));
      return receptionIdx !== -1 ? receptionIdx : 0;
    })();

    const resolvedEvents = rawEvents.map((ev: any, index: number) => {
      if (!aliasConfig) return ev;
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
      }))
    };
  } catch (error) {
    console.error('getInvitationByDomainOrSlug critical error:', error);
    throw error;
  }
}
