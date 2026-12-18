export type WeddingStatus = 'draft' | 'published' | 'archived';

export interface LoveStoryItem {
  year?: string;
  title: string;
  description: string;
}

export interface Wedding {
  id: string;
  slug: string;
  bride_name: string;
  groom_name: string;
  bride_full_name: string;
  groom_full_name: string;
  wedding_date: string;
  venue_name: string;
  venue_address: string;
  maps_url: string;
  story: LoveStoryItem[];
  music_url: string | null;
  template: string;
  status: WeddingStatus;
  purchase_price?: number | null;
  acquisition_channel?: AcquisitionChannel | null;
  acquisition_platform?: AcquisitionPlatform | null;
  fg_partner_id?: string | null;
  fg_commission?: number | null;
  acquisition_campaign?: string | null;
  deleted_at: string | null;
  deleted_by: string | null;
  created_at: string;
  updated_at: string;
}

export type GuestEventGroup = string;

export interface SlugAliasConfig {
  label?: string;
  weddingDate?: string;
  startTime?: string;
  endTime?: string;
}

export interface ThemeConfig {
  theme: {
    primaryColor: string;
    secondaryColor: string;
    textColor: string;
    bgColor: string;
    fontHeading: string;
    fontBody: string;
  };
  layout: {
    heroStyle: 'centered' | 'split';
    galleryColumns: number;
  };
  customCss?: string;
  assets?: {
    coverImage?: string;
    heroImage?: string;
    ogImage?: string;
    heroImageTwo?: string;
    heroImageThree?: string;
    brideImage?: string;
    groomImage?: string;
    videoUrl?: string;
    heroVideo?: string;
    videoPoster?: string;
    posterImage?: string;
    logoImage?: string;
    fgLogoImage?: string;
    closingImage?: string;
    eventImage?: string;
    rsvpImage?: string;
    countdownImage?: string;
    sliderImages?: string[];
    coverSliderImages?: string[];
  };
  content?: {
    instagramUrl?: string;
    groomInstagramUrl?: string;
    brideInstagramUrl?: string;
    groomFatherName?: string;
    groomMotherName?: string;
    brideFatherName?: string;
    brideMotherName?: string;
    groomAddress?: string;
    brideAddress?: string;
    parentDeceasedStyle?: 'default' | 'cross';
    rsvpMaxGuests?: number;
    heroEyebrow?: string;
    galleryVideoUrls?: string[];
    fgLogoLabel?: string;
    fgLogoLinkUrl?: string;
    fgLogoColorMode?: 'original' | 'white';
    primarySessionLabel?: string;
    eventALabel?: string;
    eventBLabel?: string;
    sessionLabels?: string[];
    sessionQuotas?: Array<number | null>;
    slugAliases?: Record<string, SlugAliasConfig>;
    [key: string]: any;
  };
}

export interface SectionToggles {
  hero: boolean;
  countdown: boolean;
  coupleInfo: boolean;
  eventDetails: boolean;
  story: boolean;
  gallery: boolean;
  rsvp: boolean;
  wishes: boolean;
  gift: boolean;
  music: boolean;
  share: boolean;
  video?: boolean;
  heroVideoEnabled?: boolean;
  coverSlideshowEnabled?: boolean;
  livestream?: boolean;
  introAnimation?: boolean;
  dresscode?: boolean;
  hideGuestWithoutTo?: boolean;
}

export interface InvitationSettings {
  id: string;
  wedding_id: string;
  rsvp_enabled: boolean;
  music_enabled: boolean;
  music_autoplay: boolean;
  countdown_enabled: boolean;
  gallery_enabled: boolean;
  wishes_enabled: boolean;
  gift_enabled: boolean;
  share_enabled: boolean;
  view_counter_enabled: boolean;
  maintenance_mode: boolean;
  expiration_date: string | null;
  password_protection_enabled: boolean;
  access_password: string | null;
  double_event_enabled?: boolean;
  private_guest_only?: boolean;
  sections: SectionToggles;
  theme_config: ThemeConfig;
  created_at: string;
  updated_at: string;
}

export interface WeddingEvent {
  id: string;
  wedding_id: string;
  event_name: string;
  event_date: string;
  start_time: string;
  end_time: string;
  venue_name: string;
  venue_address: string;
  maps_url: string;
  sort_order: number;
  created_at: string;
}

export interface GalleryImage {
  id: string;
  wedding_id: string;
  image_url: string;
  sort_order: number;
  created_at: string;
}

export interface GiftAccount {
  id: string;
  wedding_id: string;
  bank_name: string;
  bank_logo?: string;
  account_number: string;
  account_name: string;
  qris_url: string | null;
  sort_order: number;
  created_at: string;
}

export interface RSVP {
  id: string;
  wedding_id: string;
  guest_name: string;
  attendance_status: 'attending' | 'declined' | 'tentative';
  guest_count: number;
  event_group?: GuestEventGroup | null;
  message: string | null;
  created_at: string;
}

export interface InvitationView {
  id: string;
  wedding_id: string;
  ip_hash: string;
  user_agent: string;
  created_at: string;
}

export interface CustomDomain {
  id: string;
  wedding_id: string;
  domain: string;
  status: string;
  ssl_status: string;
  created_at: string;
}

export interface FullInvitationData {
  wedding: Wedding;
  settings: InvitationSettings;
  events: WeddingEvent[];
  gallery: GalleryImage[];
  gifts: GiftAccount[];
  wishes: RSVP[];
  matchedGuest?: {
    id: string;
    guest_name: string;
    event_group: GuestEventGroup;
  } | null;
}

export type ActivityActorType = 'admin' | 'client' | 'guest' | 'system';

export type AcquisitionChannel = 'ads' | 'fg' | 'organic' | 'referral' | 'repeat' | 'direct';
export type AdPlatform = 'meta_ig' | 'tiktok' | 'meta_fb' | 'google' | 'other';
export type OrganicPlatform = 'ig_organic' | 'tiktok_organic' | 'google_organic' | 'other_organic';
export type AcquisitionPlatform = AdPlatform | OrganicPlatform | string;

export interface FgPartner {
  id: string;
  name: string;
  name_key: string;
  instagram_url: string | null;
  whatsapp: string | null;
  logo_url: string | null;
  logo_color_mode: 'original' | 'white';
  default_label: string | null;
  notes: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface AdSpend {
  id: string;
  platform: AdPlatform;
  spend_date: string;
  period_end: string | null;
  campaign_name: string | null;
  landing_target: string | null;
  amount: number;
  tax_amount: number;
  leads_count: number | null;
  notes: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export type ActivityActionType =
  | 'invitation.create'
  | 'invitation.update'
  | 'invitation.duplicate'
  | 'invitation.soft_delete'
  | 'invitation.restore'
  | 'invitation.permanent_delete'
  | 'invitation.reset_views'
  | 'invitation.reset_activities'
  | 'invitation.reset_rsvps'
  | 'invitation.reset_client_password'
  | 'ad_spend.create'
  | 'ad_spend.update'
  | 'ad_spend.delete'
  | 'fg_partner.create'
  | 'fg_partner.update'
  | 'fg_partner.delete'
  | 'acquisition.assign'
  | 'rsvp.submit'
  | 'rsvp.delete'
  | 'platform.update'
  | 'revision.checkpoint'
  | 'revision.restore'
  | 'auth.login'
  | 'auth.login_failed'
  | 'auth.logout'
  | 'auth.setup'
  | 'auth.password_change'
  | string;

export type ActivityScopeKind =
  | 'invitation'
  | 'deleted_invitation'
  | 'platform'
  | 'ad_spend'
  | 'fg_partner'
  | 'auth_admin'
  | 'auth_unknown'
  | 'system';

export interface ActivityLogItem {
  id: string;
  wedding_id: string | null;
  slug: string | null;
  actor_type: ActivityActorType;
  actor_name: string | null;
  action: ActivityActionType;
  entity_type: string;
  entity_id: string | null;
  description: string;
  metadata: Record<string, any>;
  created_at: string;
}

export interface EnrichedActivityLogItem extends ActivityLogItem {
  resolved_slug: string | null;
  wedding_exists: boolean;
  wedding_deleted: boolean;
  slug_renamed_from: string | null;
  scope_kind: ActivityScopeKind;
  scope_label: string;
}

export interface CreateActivityLogInput {
  wedding_id?: string | null;
  slug?: string | null;
  actor_type?: ActivityActorType;
  actor_name?: string | null;
  action: ActivityActionType;
  entity_type?: string;
  entity_id?: string | null;
  description: string;
  metadata?: Record<string, any>;
}

export interface RevisionSnapshot {
  wedding: Wedding;
  settings: InvitationSettings | null;
  events: WeddingEvent[];
  gallery: GalleryImage[];
  gifts: GiftAccount[];
  captured_at: string;
}

export interface RevisionDiffItem {
  field: string;
  label: string;
  category: 'mempelai' | 'acara' | 'tema' | 'fitur' | 'galeri' | 'kado' | 'lainnya' | 'couple' | 'events' | 'theme' | 'features' | 'gallery' | 'gifts' | 'other';
  oldValue: any;
  newValue: any;
}

export interface InvitationRevision {
  id: string;
  wedding_id: string;
  revision_number: number;
  title: string;
  note: string | null;
  created_by: string;
  snapshot: RevisionSnapshot;
  changes_summary: string[];
  created_at: string;
}
