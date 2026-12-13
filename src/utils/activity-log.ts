import type {
  ActivityActorType,
  ActivityLogItem,
  ActivityScopeKind,
  EnrichedActivityLogItem
} from '../types';
import { decodeHtmlEntities } from './template-helpers';

export interface ActivityWeddingRef {
  id: string;
  slug: string;
  deleted_at: string | null;
}

export const ACTIVITY_SCOPE_FILTERS = {
  PLATFORM: '__scope:platform',
  AD_SPEND: '__scope:ad_spend',
  FG_PARTNER: '__scope:fg_partner',
  AUTH_ADMIN: '__scope:auth_admin'
} as const;

export const KNOWN_ACTIVITY_ACTION_OPTIONS: Array<{ group: string; value: string; label: string }> = [
  { group: 'Invitations', value: 'invitation.create', label: '✨ Create Invitation' },
  { group: 'Invitations', value: 'invitation.update', label: '✏️ Update Invitation' },
  { group: 'Invitations', value: 'invitation.duplicate', label: '📋 Duplicate Invitation' },
  { group: 'Invitations', value: 'invitation.soft_delete', label: '🗑️ Soft Delete' },
  { group: 'Invitations', value: 'invitation.restore', label: '♻️ Restore Invitation' },
  { group: 'Invitations', value: 'invitation.permanent_delete', label: '🔥 Permanent Delete' },
  { group: 'Invitations', value: 'invitation.reset_activities', label: '🔄 Reset Activities' },
  { group: 'Invitations', value: 'invitation.reset_rsvps', label: '🧹 Reset RSVPs' },
  { group: 'Invitations', value: 'invitation.reset_client_password', label: '🔐 Reset Client Password' },
  { group: 'Revisions', value: 'revision.checkpoint', label: '🔖 Manual Checkpoint' },
  { group: 'Revisions', value: 'revision.restore', label: '⏪ Rollback Revision' },
  { group: 'RSVP & Guests', value: 'rsvp.submit', label: '💌 Guest RSVP' },
  { group: 'RSVP & Guests', value: 'rsvp.delete', label: '❌ Delete RSVP' },
  { group: 'Acquisition & Partners', value: 'acquisition.assign', label: '📣 Assign Source' },
  { group: 'Acquisition & Partners', value: 'ad_spend.create', label: '💸 Create Ad Spend' },
  { group: 'Acquisition & Partners', value: 'ad_spend.update', label: '💸 Update Ad Spend' },
  { group: 'Acquisition & Partners', value: 'ad_spend.delete', label: '🗑️ Delete Ad Spend' },
  { group: 'Acquisition & Partners', value: 'fg_partner.create', label: '📷 Create FG Partner' },
  { group: 'Acquisition & Partners', value: 'fg_partner.update', label: '📷 Update FG Partner' },
  { group: 'Acquisition & Partners', value: 'fg_partner.delete', label: '🗑️ Delete FG Partner' },
  { group: 'Platform & Auth', value: 'platform.update', label: '⚙️ Platform Settings' },
  { group: 'Platform & Auth', value: 'auth.login', label: '🔑 Login Success' },
  { group: 'Platform & Auth', value: 'auth.login_failed', label: '⚠️ Login Failed' },
  { group: 'Platform & Auth', value: 'auth.logout', label: '🚪 Logout' },
  { group: 'Platform & Auth', value: 'auth.setup', label: '🎉 Client Setup' },
  { group: 'Platform & Auth', value: 'auth.password_change', label: '🔒 Password Changed' }
];

export const KNOWN_ACTIVITY_ACTIONS: string[] = [
  ...KNOWN_ACTIVITY_ACTION_OPTIONS.map((o) => o.value),
  'invitation.reset_views'
];

export function resolveActorFallback(actorType?: ActivityActorType | string): string {
  switch (actorType) {
    case 'guest':
      return 'Guest';
    case 'client':
      return 'Client';
    case 'system':
      return 'System';
    default:
      return 'Admin';
  }
}

export function resolveActivityScope(
  log: Pick<ActivityLogItem, 'wedding_id' | 'slug' | 'action' | 'entity_type' | 'actor_type'>,
  weddingsById: Map<string, ActivityWeddingRef>,
  weddingsBySlug: Map<string, ActivityWeddingRef>
): {
  resolved_slug: string | null;
  wedding_exists: boolean;
  wedding_deleted: boolean;
  slug_renamed_from: string | null;
  scope_kind: ActivityScopeKind;
  scope_label: string;
} {
  const rawSlug = log.slug && log.slug.trim() ? log.slug.trim() : null;
  const weddingById = log.wedding_id ? weddingsById.get(log.wedding_id) : undefined;
  const canLookupBySlug =
    Boolean(rawSlug) &&
    !log.wedding_id &&
    log.action !== 'invitation.permanent_delete';
  const weddingBySlug = canLookupBySlug && rawSlug ? weddingsBySlug.get(rawSlug.toLowerCase()) : undefined;
  const wedding = weddingById || weddingBySlug;

  if (log.action === 'auth.login_failed' && !log.wedding_id && !wedding) {
    return {
      resolved_slug: rawSlug,
      wedding_exists: false,
      wedding_deleted: false,
      slug_renamed_from: null,
      scope_kind: 'auth_unknown',
      scope_label: rawSlug ? `Account: ${rawSlug}` : 'Client Auth'
    };
  }

  if (wedding) {
    return {
      resolved_slug: wedding.slug,
      wedding_exists: true,
      wedding_deleted: Boolean(wedding.deleted_at),
      slug_renamed_from: rawSlug && rawSlug !== wedding.slug ? rawSlug : null,
      scope_kind: 'invitation',
      scope_label: wedding.slug
    };
  }

  if (rawSlug) {
    return {
      resolved_slug: rawSlug,
      wedding_exists: false,
      wedding_deleted: true,
      slug_renamed_from: null,
      scope_kind: 'deleted_invitation',
      scope_label: rawSlug
    };
  }

  if (log.wedding_id) {
    return {
      resolved_slug: null,
      wedding_exists: false,
      wedding_deleted: true,
      slug_renamed_from: null,
      scope_kind: 'deleted_invitation',
      scope_label: 'Deleted Invitation'
    };
  }

  const entityType = String(log.entity_type || '').toLowerCase();
  const action = String(log.action || '').toLowerCase();

  if (entityType === 'platform' || action.startsWith('platform.')) {
    return {
      resolved_slug: null,
      wedding_exists: false,
      wedding_deleted: false,
      slug_renamed_from: null,
      scope_kind: 'platform',
      scope_label: 'Global (Platform)'
    };
  }

  if (entityType === 'ad_spend' || action.startsWith('ad_spend.')) {
    return {
      resolved_slug: null,
      wedding_exists: false,
      wedding_deleted: false,
      slug_renamed_from: null,
      scope_kind: 'ad_spend',
      scope_label: 'Ad Spend'
    };
  }

  if (entityType === 'fg_partner' || action.startsWith('fg_partner.')) {
    return {
      resolved_slug: null,
      wedding_exists: false,
      wedding_deleted: false,
      slug_renamed_from: null,
      scope_kind: 'fg_partner',
      scope_label: 'FG Partner'
    };
  }

  if (entityType === 'auth' || action.startsWith('auth.')) {
    return {
      resolved_slug: null,
      wedding_exists: false,
      wedding_deleted: false,
      slug_renamed_from: null,
      scope_kind: 'auth_admin',
      scope_label: log.actor_type === 'admin' ? 'Admin Portal' : 'Auth'
    };
  }

  return {
    resolved_slug: null,
    wedding_exists: false,
    wedding_deleted: false,
    slug_renamed_from: null,
    scope_kind: 'system',
    scope_label: 'System'
  };
}

export function enrichActivityLogItems(
  logs: ActivityLogItem[],
  weddingsById: Map<string, ActivityWeddingRef>,
  weddingsBySlug: Map<string, ActivityWeddingRef>
): EnrichedActivityLogItem[] {
  return logs.map((log) => {
    const scope = resolveActivityScope(log, weddingsById, weddingsBySlug);
    return {
      ...log,
      actor_name: log.actor_name ? decodeHtmlEntities(log.actor_name) : null,
      description: decodeHtmlEntities(log.description),
      ...scope
    };
  });
}
