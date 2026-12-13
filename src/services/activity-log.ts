import { getSupabaseAdmin } from '../lib/supabase-admin';
import type {
  ActivityLogItem,
  CreateActivityLogInput,
  EnrichedActivityLogItem
} from '../types';
import {
  ACTIVITY_SCOPE_FILTERS,
  KNOWN_ACTIVITY_ACTIONS,
  enrichActivityLogItems,
  resolveActorFallback,
  type ActivityWeddingRef
} from '../utils/activity-log';

export { ACTIVITY_SCOPE_FILTERS, enrichActivityLogItems, resolveActorFallback, type ActivityWeddingRef };

function quotePostgrestValue(value: string): string {
  return JSON.stringify(value);
}

function escapeIlikeTerm(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

const KNOWN_ACTIONS_IN_LIST = `(${KNOWN_ACTIVITY_ACTIONS.map((a) => quotePostgrestValue(a)).join(',')})`;

/**
 * Safely logs an activity to the activity_logs table.
 * Guaranteed non-blocking & fail-safe: will NEVER throw an unhandled error to caller.
 */
export async function logActivity(
  entry: CreateActivityLogInput,
  runtimeEnv?: Record<string, string | undefined>
): Promise<void> {
  try {
    const supabase = await getSupabaseAdmin(runtimeEnv);
    const weddingId = entry.wedding_id && entry.wedding_id.trim() ? entry.wedding_id.trim() : null;
    let slug = entry.slug && entry.slug.trim() ? entry.slug.trim() : null;

    if (weddingId && !slug) {
      const { data: wedding } = await supabase
        .from('weddings')
        .select('slug')
        .eq('id', weddingId)
        .maybeSingle();
      if (wedding?.slug) {
        slug = String(wedding.slug).trim() || null;
      }
    }

    const actorType = (entry.actor_type || 'admin').slice(0, 50);
    const actorName = (
      entry.actor_name && entry.actor_name.trim()
        ? entry.actor_name.trim()
        : resolveActorFallback(actorType)
    ).slice(0, 255);

    const insertPayload = {
      wedding_id: weddingId,
      slug: slug ? slug.slice(0, 255) : null,
      actor_type: actorType,
      actor_name: actorName,
      action: String(entry.action || 'unknown').trim().slice(0, 100),
      entity_type: String(entry.entity_type || 'invitation').trim().slice(0, 50),
      entity_id: entry.entity_id ? String(entry.entity_id).trim().slice(0, 255) : null,
      description: String(entry.description || '').trim().slice(0, 1000),
      metadata: entry.metadata || {}
    };

    const { error } = await supabase
      .from('activity_logs')
      .insert(insertPayload);

    if (error) {
      console.warn('[ActivityLog] Non-critical: Failed to insert activity log:', error.message);
    }
  } catch (err) {
    console.warn('[ActivityLog] Non-critical exception during logging:', err instanceof Error ? err.message : err);
  }
}

export interface GetActivityLogsOptions {
  weddingId?: string;
  slug?: string;
  action?: string;
  actorType?: string;
  entityType?: string;
  search?: string;
  limit?: number;
  offset?: number;
  runtimeEnv?: Record<string, string | undefined>;
}

export interface ActivityLogsResponse {
  items: EnrichedActivityLogItem[];
  total: number;
}

/**
 * Retrieves activity logs with optional filtering, pagination, and live wedding resolution.
 */
export async function getActivityLogs(options: GetActivityLogsOptions = {}): Promise<ActivityLogsResponse> {
  try {
    const supabase = await getSupabaseAdmin(options.runtimeEnv);
    const limit = Math.min(Math.max(options.limit || 50, 1), 200);
    const offset = Math.max(options.offset || 0, 0);

    let query = supabase
      .from('activity_logs')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false });

    if (options.weddingId) {
      query = query.eq('wedding_id', options.weddingId);
    }

    if (options.slug) {
      const slugFilter = options.slug.trim();
      if (slugFilter === ACTIVITY_SCOPE_FILTERS.PLATFORM) {
        query = query.eq('entity_type', 'platform');
      } else if (slugFilter === ACTIVITY_SCOPE_FILTERS.AD_SPEND) {
        query = query.eq('entity_type', 'ad_spend');
      } else if (slugFilter === ACTIVITY_SCOPE_FILTERS.FG_PARTNER) {
        query = query.eq('entity_type', 'fg_partner');
      } else if (slugFilter === ACTIVITY_SCOPE_FILTERS.AUTH_ADMIN) {
        query = query.eq('entity_type', 'auth').eq('actor_type', 'admin');
      } else {
        const { data: targetWedding } = await supabase
          .from('weddings')
          .select('id, slug')
          .eq('slug', slugFilter)
          .maybeSingle();

        if (targetWedding?.id) {
          query = query.or(`slug.eq.${quotePostgrestValue(slugFilter)},wedding_id.eq.${targetWedding.id}`);
        } else {
          query = query.eq('slug', slugFilter);
        }
      }
    }

    if (options.action) {
      if (options.action === 'invitation.reset_activities') {
        query = query.in('action', ['invitation.reset_activities', 'invitation.reset_views']);
      } else {
        query = query.eq('action', options.action);
      }
    }

    if (options.actorType) {
      query = query.eq('actor_type', options.actorType);
    }

    if (options.entityType) {
      query = query.eq('entity_type', options.entityType);
    }

    if (options.search && options.search.trim()) {
      const rawSearch = options.search.trim().slice(0, 120);
      const escapedLike = escapeIlikeTerm(rawSearch);
      const quotedTerm = quotePostgrestValue(`%${escapedLike}%`);
      const clauses = [
        `description.ilike.${quotedTerm}`,
        `slug.ilike.${quotedTerm}`,
        `actor_name.ilike.${quotedTerm}`,
        `action.ilike.${quotedTerm}`
      ];

      const { data: matchedWeddings } = await supabase
        .from('weddings')
        .select('id')
        .ilike('slug', `%${escapedLike}%`)
        .limit(25);

      const matchedIds = (matchedWeddings || []).map((w: any) => w.id).filter(Boolean);
      if (matchedIds.length > 0) {
        clauses.push(`wedding_id.in.(${matchedIds.join(',')})`);
      }

      query = query.or(clauses.join(','));
    }

    query = query.range(offset, offset + limit - 1);

    const { data, count, error } = await query;

    if (error) {
      if ((error as any).code === 'PGRST103' && offset > 0) {
        const retry = await query.range(0, 0);
        return { items: [], total: retry.count || 0 };
      }
      console.warn('[ActivityLog] Failed to fetch logs:', error.message);
      return { items: [], total: 0 };
    }

    const rawLogs = (data || []) as ActivityLogItem[];
    if (rawLogs.length === 0) {
      return { items: [], total: count || 0 };
    }

    const weddingIds = Array.from(
      new Set(rawLogs.map((row) => row.wedding_id).filter((id): id is string => Boolean(id)))
    );
    const lookupSlugs = Array.from(
      new Set(
        rawLogs
          .filter((row) => !row.wedding_id && row.slug && row.action !== 'invitation.permanent_delete')
          .map((row) => row.slug!.trim())
          .filter(Boolean)
      )
    );

    const [byIdRes, bySlugRes] = await Promise.all([
      weddingIds.length > 0
        ? supabase.from('weddings').select('id, slug, deleted_at').in('id', weddingIds)
        : Promise.resolve({ data: [] as ActivityWeddingRef[], error: null }),
      lookupSlugs.length > 0
        ? supabase.from('weddings').select('id, slug, deleted_at').in('slug', lookupSlugs)
        : Promise.resolve({ data: [] as ActivityWeddingRef[], error: null })
    ]);

    const weddingsById = new Map<string, ActivityWeddingRef>();
    const weddingsBySlug = new Map<string, ActivityWeddingRef>();

    for (const w of [...(byIdRes.data || []), ...(bySlugRes.data || [])] as ActivityWeddingRef[]) {
      if (w?.id) weddingsById.set(w.id, w);
      if (w?.slug) weddingsBySlug.set(w.slug.toLowerCase(), w);
    }

    return {
      items: enrichActivityLogItems(rawLogs, weddingsById, weddingsBySlug),
      total: count || 0
    };
  } catch (err) {
    console.warn('[ActivityLog] Exception fetching logs:', err);
    return { items: [], total: 0 };
  }
}

export interface ActivityFilterOptions {
  activeSlugs: string[];
  trashedSlugs: string[];
  deletedSlugs: string[];
  actions: string[];
}

/**
 * Lightweight, bounded filter option loader for Audit Records dropdowns (safe for Supabase egress).
 */
export async function getActivityFilterOptions(
  runtimeEnv?: Record<string, string | undefined>
): Promise<ActivityFilterOptions> {
  try {
    const supabase = await getSupabaseAdmin(runtimeEnv);

    const [weddingsRes, deletedSlugRes, extraActionsRes] = await Promise.all([
      supabase.from('weddings').select('slug, deleted_at').order('slug', { ascending: true }),
      supabase
        .from('activity_logs')
        .select('slug')
        .is('wedding_id', null)
        .not('slug', 'is', null)
        .neq('action', 'auth.login_failed')
        .limit(500),
      supabase
        .from('activity_logs')
        .select('action')
        .not('action', 'in', KNOWN_ACTIONS_IN_LIST)
        .limit(100)
    ]);

    const activeSlugs: string[] = [];
    const trashedSlugs: string[] = [];
    const knownWeddingSlugs = new Set<string>();

    for (const w of (weddingsRes.data || []) as Array<{ slug: string; deleted_at: string | null }>) {
      if (!w?.slug) continue;
      knownWeddingSlugs.add(w.slug.toLowerCase());
      if (w.deleted_at) trashedSlugs.push(w.slug);
      else activeSlugs.push(w.slug);
    }

    const deletedSlugsSet = new Set<string>();
    for (const row of (deletedSlugRes.data || []) as Array<{ slug: string | null }>) {
      const slug = row.slug?.trim();
      if (slug && !knownWeddingSlugs.has(slug.toLowerCase())) {
        deletedSlugsSet.add(slug);
      }
    }

    const extraActionsSet = new Set<string>();
    for (const row of (extraActionsRes.data || []) as Array<{ action: string | null }>) {
      if (row.action) extraActionsSet.add(row.action);
    }

    return {
      activeSlugs,
      trashedSlugs,
      deletedSlugs: Array.from(deletedSlugsSet).sort(),
      actions: Array.from(extraActionsSet).sort()
    };
  } catch (err) {
    console.warn('[ActivityLog] Failed to load filter options:', err);
    return { activeSlugs: [], trashedSlugs: [], deletedSlugs: [], actions: [] };
  }
}

/**
 * Retrieves summary statistics of recent platform activities.
 */
export async function getActivityStats(runtimeEnv?: Record<string, string | undefined>) {
  try {
    const supabase = await getSupabaseAdmin(runtimeEnv);
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const [totalRes, recentRes, revisionRes, adminModRes] = await Promise.all([
      supabase
        .from('activity_logs')
        .select('id', { count: 'exact', head: true }),
      supabase
        .from('activity_logs')
        .select('id', { count: 'exact', head: true })
        .gte('created_at', oneDayAgo),
      supabase
        .from('invitation_revisions')
        .select('id', { count: 'exact', head: true })
        .gte('created_at', oneDayAgo),
      supabase
        .from('activity_logs')
        .select('id', { count: 'exact', head: true })
        .gte('created_at', oneDayAgo)
        .eq('actor_type', 'admin')
        .not('action', 'like', 'auth.%')
    ]);

    return {
      totalLogs: totalRes.count || 0,
      recent24h: recentRes.count || 0,
      revisionCount24h: revisionRes.count || 0,
      adminActions24h: adminModRes.count || 0
    };
  } catch {
    return {
      totalLogs: 0,
      recent24h: 0,
      revisionCount24h: 0,
      adminActions24h: 0
    };
  }
}
