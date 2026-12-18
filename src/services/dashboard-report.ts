import { supabase, fetchAllRows } from '../lib/supabase';
import { getSupabaseAdmin } from '../lib/supabase-admin';
import type { GuestEventGroup, LoveStoryItem } from '../types';
import {
  buildGuestEventOptions,
  decodeHtmlEntities,
  getEventSessionLabels,
  isMissingColumnError,
  isMissingRelationError,
  isMissingRpcError,
  normalizeEventGroup,
  normalizeGuestNameKey,
  normalizeParentDeceasedStyle
} from '../utils/template-helpers';
import { ANALYTICS_EVENT_CONFIG, VENDOR_EVENT_TYPE_SET, fetchWeddingViewCountsMap } from './analytics-api';
import { buildTemplateHalfPriceMap, getPlatformSettings } from './platform-settings';
import { toMakassarDateKey } from '../utils/acquisition';

export type DashboardUsageStatus = 'used' | 'claimed' | 'not_claimed';

export function resolveDashboardStatus(
  clientClaimed: boolean,
  sentInvitationCount: number
): DashboardUsageStatus {
  if (sentInvitationCount > 0) return 'used';
  if (clientClaimed) return 'claimed';
  return 'not_claimed';
}

export interface SlugReport {
  weddingId: string;
  slug: string;
  coupleName: string;
  weddingDate: string;
  status: string;
  template: string;
  purchasePrice: number | null;
  acquisitionChannel?: string | null;
  acquisitionPlatform?: string | null;
  fgPartnerId?: string | null;
  fgPartnerName?: string | null;
  fgCommission?: number;
  acquisitionCampaign?: string | null;
  customDomain: string | null;
  isMaintenance: boolean;
  isExpired: boolean;
  passwordProtected: boolean;
  doubleEventEnabled?: boolean;
  privateGuestOnly?: boolean;
  clientClaimed?: boolean;
  sentInvitationCount?: number;
  dashboardStatus?: DashboardUsageStatus;
  viewCount: number;
  rsvpCount: number;
  attendingCount: number;
  declinedCount: number;
  tentativeCount: number;
  guestCount: number;
  wishesCount: number;
  latestRsvpAt: string | null;
  createdAt: string;
  deletedAt: string | null;
  deletedBy: string | null;
}

export interface DashboardReport {
  generatedAt: string;
  schemaMissingPurchasePrice?: boolean;
  schemaMissingAcquisition?: boolean;
  totals: {
    invitations: number;
    published: number;
    archived: number;
    draft: number;
    views: number;
    rsvps: number;
    attending: number;
    declined: number;
    tentative: number;
    guests: number;
    wishes: number;
    deleted: number;
    revenue: number;
    paidInvitations: number;
    totalAdSpend: number;
    totalFgCommission: number;
    netRevenue: number;
  };
  reports: SlugReport[];
  deletedReports: SlugReport[];
}

export interface PlatformTemplateStat {
  template: string;
  label: string;
  count: number;
  newOrders: number;
  activeInPeriodCount: number;
  publishedCount: number;
  paidCount: number;
  revenue: number;
  revenueSharePercent: number;
  views: number;
  viewsSharePercent: number;
  avgViews: number;
  rsvps: number;
  attending: number;
  guests: number;
  wishes: number;
  rsvpRatePercent: number;
}

export interface PlatformLeaderboardItem {
  weddingId: string;
  slug: string;
  coupleName: string;
  template: string;
  status: string;
  viewCount: number;
  rsvpCount: number;
  attendingCount: number;
  guestCount: number;
  wishesCount: number;
  conversionPercent: number;
  acquisitionChannel: string | null;
  purchasePrice: number | null;
}

export interface PlatformInsightsSummary {
  templatePerformance: PlatformTemplateStat[];
  rsvpStats: {
    totalRsvps: number;
    attending: number;
    declined: number;
    tentative: number;
    attendingPercent: number;
    declinedPercent: number;
    tentativePercent: number;
    totalGuests: number;
    avgGuestsPerRsvp: number;
    wishesCount: number;
    wishesRatePercent: number;
    viewToRsvpRatePercent: number;
    avgViewsPerSlug: number;
  };
  inventoryHealth: {
    total: number;
    published: number;
    draft: number;
    archived: number;
    liveAccessible: number;
    maintenanceCount: number;
    expiredCount: number;
    passwordCount: number;
    doubleEventCount: number;
    privateGuestCount: number;
    customDomainCount: number;
  };
  topByViews: PlatformLeaderboardItem[];
  topByRsvps: PlatformLeaderboardItem[];
}

export type OverviewPeriodPreset = 'today' | '7d' | '30d' | '90d' | 'all' | 'custom';

export interface OverviewPeriodFilter {
  preset: OverviewPeriodPreset;
  days: number;
  isCustom: boolean;
  seriesGranularity: 'day' | 'hour';
  startDate: string | null;
  endDate: string | null;
  sinceIso: string | null;
  untilIso: string | null;
  label: string;
}

export interface PlatformAnalyticsOverview {
  days: number;
  seriesGranularity: 'day' | 'hour';
  period: OverviewPeriodFilter & { chartTruncated?: boolean };
  schemaMissingOverviewRpc: boolean;
  schemaMissingRangeRpc: boolean;
  totalViews: number;
  totalEvents: number;
  totalRsvps: number;
  funnel: {
    views: number;
    openCover: number;
    openRatePercent: number;
    keyInteractions: number;
    rsvps: number;
    rsvpRatePercent: number;
  };
  vendorLeads: {
    whatsapp: number;
    instagram: number;
    site: number;
    fgLogo: number;
    totalSenaddaLeads: number;
    totalAllVendorClicks: number;
    leadsPer1kViews: number;
  };
  featureInteractions: Array<{
    eventType: string;
    label: string;
    icon: string;
    categoryLabel: string;
    count: number;
    percentOfViews: number;
  }>;
  deviceStats: {
    mobile: number;
    desktop: number;
    tablet: number;
    mobilePercent: number;
    desktopPercent: number;
    tabletPercent: number;
  };
  browserStats: Array<{
    browser: string;
    count: number;
    percent: number;
  }>;
  topVendorSlugs: Array<{
    slug: string;
    vendorClicks: number;
    waClicks: number;
    igClicks: number;
    siteClicks: number;
    fgClicks: number;
  }>;
  dailySeries: Array<{
    date: string;
    label: string;
    views: number;
    rsvps: number;
    vendorLeads: number;
  }>;
  rsvpStats: PlatformInsightsSummary['rsvpStats'];
  templatePerformance: PlatformTemplateStat[];
  topByViews: PlatformLeaderboardItem[];
  topByRsvps: PlatformLeaderboardItem[];
}

export interface SlugReportDetail {
  generatedAt: string;
  schemaMissingGuestEvents?: boolean;
  summary: SlugReport;
  wedding: {
    id: string;
    slug: string;
    brideName: string;
    groomName: string;
    brideFullName: string;
    groomFullName: string;
    weddingDate: string;
    venueName: string;
    venueAddress: string;
    mapsUrl: string;
    musicUrl: string | null;
    story: LoveStoryItem[];
    template: string;
    status: string;
    purchasePrice: number | null;
    acquisitionChannel?: string | null;
    acquisitionPlatform?: string | null;
    fgPartnerId?: string | null;
    fgPartnerName?: string | null;
    fgCommission?: number;
    acquisitionCampaign?: string | null;
    createdAt: string;
    updatedAt: string;
  };
  settings: {
    rsvpEnabled: boolean;
    musicEnabled: boolean;
    countdownEnabled: boolean;
    galleryEnabled: boolean;
    wishesEnabled: boolean;
    giftEnabled: boolean;
    storyEnabled: boolean;
    viewCounterEnabled: boolean;
    maintenanceMode: boolean;
    expirationDate: string | null;
    passwordProtectionEnabled: boolean;
    accessPassword: string | null;
    doubleEventEnabled: boolean;
    privateGuestOnly: boolean;
    hideGuestWithoutTo: boolean;
    videoEnabled: boolean;
    heroVideoEnabled: boolean;
    coverSlideshowEnabled: boolean;
    introAnimationEnabled: boolean;
    customCss: string;
    assets: {
      heroVideo?: string;
      heroImage?: string;
      brideImage?: string;
      groomImage?: string;
      logoImage?: string;
      fgLogoImage?: string;
      closingImage?: string;
      eventImage?: string;
      rsvpImage?: string;
      countdownImage?: string;
      sliderImages?: string[];
      coverSliderImages?: string[];
      [key: string]: any;
    };

    content: {
      instagramUrl: string;
      groomInstagramUrl: string;
      brideInstagramUrl: string;
      groomFatherName: string;
      groomMotherName: string;
      groomAddress: string;
      brideFatherName: string;
      brideMotherName: string;
      brideAddress: string;
      giftDescription: string;
      thankYouMessage: string;
      heroEyebrow?: string;
      introVerse: string;
      introVerseSource: string;
      introVerseSecondary?: string;
      introVerseSecondarySource?: string;
      waTemplateReligion?: string;
      groomChildNumber?: string;
      brideChildNumber?: string;
      [key: string]: any;
    };
  } | null;
  galleryImages: Array<{
    imageUrl: string;
    sortOrder: number;
  }>;
  events: Array<{
    name: string;
    date: string;
    startTime: string;
    endTime: string;
    venueName: string;
    venueAddress: string;
    mapsUrl: string;
  }>;
  gifts: Array<{
    bankName: string;
    accountNumber: string;
    accountName: string;
    hasQris: boolean;
    qrisUrl: string;
  }>;
  rsvps: Array<{
    id: string;
    guestName: string;
    attendanceStatus: string;
    guestCount: number;
    eventGroup: GuestEventGroup | null;
    message: string | null;
    createdAt: string;
  }>;
  sentInvitations: Array<{
    id: string;
    guestName: string;
    phone: string | null;
    eventGroup: GuestEventGroup;
    sentAt: string | null;
    openedAt: string | null;
    lastOpenedAt: string | null;
    openCount: number;
    createdAt: string;
  }>;
  waTemplates: any;
  dailyViews: Array<{
    date: string;
    count: number;
  }>;
  analytics?: {
    deviceStats: {
      mobile: number;
      desktop: number;
      tablet: number;
      mobilePercent: number;
      desktopPercent: number;
      tabletPercent: number;
    };
    browserStats: Array<{
      browser: string;
      count: number;
      percent: number;
    }>;
    interactionStats: {
      openCover: number;
      clickMaps: number;
      clickCalendar: number;
      copyGift: number;
      playMusic?: number;
      playVideo?: number;
      clickWishes?: number;
      clickParticipant?: number;
      clickRsvp?: number;
      viewGallery?: number;
      clickCoupleInstagram: number;
      clickVendorWhatsApp: number;
      clickVendorInstagram: number;
      clickVendorSite: number;
      totalInteractions: number;
    };
    recentVisitors: Array<{
      guestName: string | null;
      deviceType: string;
      os: string;
      browser: string;
      city: string | null;
      country: string | null;
      createdAt: string;
    }>;
    allVisitors?: any[];
    allEvents?: Array<{
      id: string;
      eventType: string;
      guestName: string | null;
      metadata: Record<string, any>;
      createdAt: string;
    }>;
  };
}

interface CountBucket {
  views: number;
  rsvps: number;
  attending: number;
  declined: number;
  tentative: number;
  guests: number;
  wishes: number;
  latestRsvpAt: string | null;
}

const emptyBucket = (): CountBucket => ({
  views: 0,
  rsvps: 0,
  attending: 0,
  declined: 0,
  tentative: 0,
  guests: 0,
  wishes: 0,
  latestRsvpAt: null
});

const ACQUISITION_WEDDING_COLS = [
  'acquisition_channel',
  'acquisition_platform',
  'fg_partner_id',
  'fg_commission',
  'acquisition_campaign'
];

const isMissingPurchasePriceColumn = (error: any) =>
  error?.code === '42703' || String(error?.message || '').includes('purchase_price');

async function fetchDashboardWeddings(adminSupabase: Awaited<ReturnType<typeof getSupabaseAdmin>>): Promise<{
  rows: any[];
  schemaMissingPurchasePrice: boolean;
  schemaMissingAcquisition: boolean;
}> {
  const fullCols =
    'id, slug, bride_name, groom_name, wedding_date, template, status, client_password_hash, purchase_price, acquisition_channel, acquisition_platform, fg_partner_id, fg_commission, acquisition_campaign, deleted_at, deleted_by, created_at';
  const withPriceCols =
    'id, slug, bride_name, groom_name, wedding_date, template, status, client_password_hash, purchase_price, deleted_at, deleted_by, created_at';
  const baseCols =
    'id, slug, bride_name, groom_name, wedding_date, template, status, client_password_hash, deleted_at, deleted_by, created_at';

  try {
    const rows = await fetchAllRows((from, to) =>
      (adminSupabase
        .from('weddings')
        .select(fullCols)
        .order('created_at', { ascending: false })
        .range(from, to) as any)
    );
    return { rows, schemaMissingPurchasePrice: false, schemaMissingAcquisition: false };
  } catch (error) {
    if (isMissingColumnError(error, ACQUISITION_WEDDING_COLS)) {
      try {
        const rows = await fetchAllRows((from, to) =>
          (adminSupabase
            .from('weddings')
            .select(withPriceCols)
            .order('created_at', { ascending: false })
            .range(from, to) as any)
        );
        return { rows, schemaMissingPurchasePrice: false, schemaMissingAcquisition: true };
      } catch (innerErr) {
        if (!isMissingPurchasePriceColumn(innerErr)) throw innerErr;
        const rows = await fetchAllRows((from, to) =>
          (adminSupabase
            .from('weddings')
            .select(baseCols)
            .order('created_at', { ascending: false })
            .range(from, to) as any)
        );
        return { rows, schemaMissingPurchasePrice: true, schemaMissingAcquisition: true };
      }
    }
    if (!isMissingPurchasePriceColumn(error)) throw error;
    const rows = await fetchAllRows((from, to) =>
      (adminSupabase
        .from('weddings')
        .select(baseCols)
        .order('created_at', { ascending: false })
        .range(from, to) as any)
    );
    return { rows, schemaMissingPurchasePrice: true, schemaMissingAcquisition: false };
  }
}

async function fetchDashboardSettingsRows(): Promise<any[]> {
  try {
    return await fetchAllRows((from, to) =>
      (supabase
        .from('invitation_settings')
        .select('wedding_id, maintenance_mode, expiration_date, password_protection_enabled, double_event_enabled, private_guest_only')
        .range(from, to) as any)
    );
  } catch (error) {
    if (!isMissingColumnError(error, ['double_event_enabled', 'private_guest_only'])) {
      throw error;
    }
    return await fetchAllRows((from, to) =>
      (supabase
        .from('invitation_settings')
        .select('wedding_id, maintenance_mode, expiration_date, password_protection_enabled')
        .range(from, to) as any)
    );
  }
}

async function fetchDashboardAcquisitionExtras(): Promise<{
  fgNameById: Map<string, string>;
  totalAdSpend: number;
  schemaMissingAcquisitionTables: boolean;
}> {
  try {
    const adminSupabase = await getSupabaseAdmin();
    const [fgRes, spendRows] = await Promise.all([
      adminSupabase.from('fg_partners').select('id, name'),
      fetchAllRows((from, to) =>
        adminSupabase.from('ad_spends').select('amount, tax_amount').range(from, to) as any
      )
    ]);

    let schemaMissing = false;
    const fgNameById = new Map<string, string>();
    if (fgRes.error) {
      if (isMissingRelationError(fgRes.error, ['fg_partners'])) schemaMissing = true;
      else throw fgRes.error;
    } else {
      for (const row of (fgRes.data || []) as any[]) {
        fgNameById.set(row.id, row.name);
      }
    }

    let totalAdSpend = 0;
    for (const s of spendRows as any[]) {
      totalAdSpend += Number(s.amount || 0) + Number(s.tax_amount || 0);
    }

    return { fgNameById, totalAdSpend, schemaMissingAcquisitionTables: schemaMissing };
  } catch (error) {
    if (isMissingRelationError(error, ['fg_partners', 'ad_spends'])) {
      return { fgNameById: new Map(), totalAdSpend: 0, schemaMissingAcquisitionTables: true };
    }
    console.warn('[DashboardReport] Failed to load acquisition extras:', error instanceof Error ? error.message : error);
    return { fgNameById: new Map(), totalAdSpend: 0, schemaMissingAcquisitionTables: false };
  }
}

async function fetchSentInvitationCountsByWedding(
  adminSupabase: Awaited<ReturnType<typeof getSupabaseAdmin>>
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  try {
    const rows = await fetchAllRows<{ wedding_id?: string | null }>((from, to) =>
      (adminSupabase
        .from('sent_invitations')
        .select('wedding_id')
        .range(from, to) as any)
    );
    for (const row of rows) {
      if (row?.wedding_id) {
        const key = String(row.wedding_id);
        counts.set(key, (counts.get(key) || 0) + 1);
      }
    }
  } catch (error) {
    if (!isMissingRelationError(error, ['sent_invitations'])) {
      console.warn(
        '[DashboardReport] Failed to load sent_invitations counts:',
        error instanceof Error ? error.message : error
      );
    }
  }
  return counts;
}

export async function getDashboardReport(now = new Date()): Promise<DashboardReport> {
  const adminSupabase = await getSupabaseAdmin();
  const {
    rows: weddings,
    schemaMissingPurchasePrice,
    schemaMissingAcquisition: schemaMissingAcqCols
  } = await fetchDashboardWeddings(adminSupabase);

  const weddingIds = weddings.map((w: any) => w.id).filter(Boolean);

  const [
    settingsData,
    domainsData,
    viewCountsByWedding,
    rsvpsData,
    sentCountsByWedding,
    platformSettings,
    acquisitionExtras
  ] = await Promise.all([
    fetchDashboardSettingsRows(),
    fetchAllRows((from, to) =>
      (supabase
        .from('custom_domains')
        .select('wedding_id, domain, status')
        .eq('status', 'active')
        .range(from, to) as any)
    ),
    fetchWeddingViewCountsMap(adminSupabase, weddingIds),
    fetchAllRows((from, to) =>
      (supabase
        .from('rsvps')
        .select('wedding_id, attendance_status, guest_count, message, created_at')
        .order('created_at', { ascending: false })
        .range(from, to) as any)
    ),
    fetchSentInvitationCountsByWedding(adminSupabase),
    getPlatformSettings(),
    fetchDashboardAcquisitionExtras()
  ]);

  const halfPriceMap = schemaMissingPurchasePrice
    ? buildTemplateHalfPriceMap(platformSettings.home_template_cards)
    : {};

  const settingsByWedding = new Map(
    settingsData.map((settings: any) => [settings.wedding_id, settings])
  );
  const domainByWedding = new Map(
    domainsData.map((domain: any) => [domain.wedding_id, domain.domain])
  );
  const bucketByWedding = new Map<string, CountBucket>();

  const bucketFor = (weddingId: string) => {
    const current = bucketByWedding.get(weddingId);
    if (current) return current;

    const next = emptyBucket();
    bucketByWedding.set(weddingId, next);
    return next;
  };

  for (const [weddingId, count] of viewCountsByWedding.entries()) {
    bucketFor(weddingId).views = count;
  }

  for (const rsvp of rsvpsData) {
    const row = rsvp as any;
    const bucket = bucketFor(row.wedding_id);
    const guestCount = Number(row.guest_count || 0);

    bucket.rsvps += 1;
    bucket.guests += Number.isFinite(guestCount) ? guestCount : 0;
    if (row.attendance_status === 'attending') bucket.attending += 1;
    if (row.attendance_status === 'declined') bucket.declined += 1;
    if (row.attendance_status === 'tentative') bucket.tentative += 1;
    if (row.message) bucket.wishes += 1;
    if (!bucket.latestRsvpAt || new Date(row.created_at) > new Date(bucket.latestRsvpAt)) {
      bucket.latestRsvpAt = row.created_at;
    }
  }

  const reports = weddings.map((wedding: any) => {
    const settings = settingsByWedding.get(wedding.id) as any;
    const bucket = bucketByWedding.get(wedding.id) || emptyBucket();
    const isExpired = Boolean(settings?.expiration_date && new Date(settings.expiration_date) < now);

    const coupleName = formatCoupleName(wedding);

    const rawPurchasePrice = (wedding as any).purchase_price;
    const templateKey = String(wedding.template || 'noir').trim().toLowerCase();
    const purchasePrice = schemaMissingPurchasePrice
      ? (!wedding.deleted_at ? (halfPriceMap[templateKey] ?? null) : null)
      : (rawPurchasePrice !== null && rawPurchasePrice !== undefined && Number.isFinite(Number(rawPurchasePrice))
          ? Number(rawPurchasePrice)
          : null);

    return {
      weddingId: wedding.id,
      slug: wedding.slug,
      coupleName,
      weddingDate: wedding.wedding_date,
      status: wedding.status,
      template: wedding.template,
      purchasePrice,
      acquisitionChannel: (wedding as any).acquisition_channel || null,
      acquisitionPlatform: (wedding as any).acquisition_platform || null,
      fgPartnerId: (wedding as any).fg_partner_id || null,
      fgPartnerName: (wedding as any).fg_partner_id
        ? (acquisitionExtras.fgNameById.get((wedding as any).fg_partner_id) || null)
        : null,
      fgCommission: Number((wedding as any).fg_commission || 0),
      acquisitionCampaign: (wedding as any).acquisition_campaign || null,
      customDomain: domainByWedding.get(wedding.id) || null,
      isMaintenance: Boolean(settings?.maintenance_mode),
      isExpired,
      passwordProtected: Boolean(settings?.password_protection_enabled),
      doubleEventEnabled: Boolean(settings?.double_event_enabled),
      privateGuestOnly: Boolean(settings?.private_guest_only),
      clientClaimed: Boolean(wedding.client_password_hash),
      sentInvitationCount: sentCountsByWedding.get(String(wedding.id)) || 0,
      dashboardStatus: resolveDashboardStatus(
        Boolean(wedding.client_password_hash),
        sentCountsByWedding.get(String(wedding.id)) || 0
      ),
      viewCount: bucket.views,
      rsvpCount: bucket.rsvps,
      attendingCount: bucket.attending,
      declinedCount: bucket.declined,
      tentativeCount: bucket.tentative,
      guestCount: bucket.guests,
      wishesCount: bucket.wishes,
      latestRsvpAt: bucket.latestRsvpAt,
      createdAt: wedding.created_at,
      deletedAt: wedding.deleted_at,
      deletedBy: wedding.deleted_by
    };
  });

  const activeReports = reports.filter((report) => !report.deletedAt);
  const deletedReports = reports.filter((report) => report.deletedAt);

  const totals = activeReports.reduce(
    (acc, report) => {
      acc.invitations += 1;
      if (report.status === 'published') acc.published += 1;
      if (report.status === 'archived') acc.archived += 1;
      if (report.status === 'draft') acc.draft += 1;
      acc.views += report.viewCount;
      acc.rsvps += report.rsvpCount;
      acc.attending += report.attendingCount;
      acc.declined += report.declinedCount;
      acc.tentative += report.tentativeCount;
      acc.guests += report.guestCount;
      acc.wishes += report.wishesCount;
      if (report.purchasePrice && report.purchasePrice > 0) {
        acc.revenue += report.purchasePrice;
        acc.paidInvitations += 1;
      }
      if (report.acquisitionChannel === 'fg' && report.fgCommission && report.fgCommission > 0) {
        acc.totalFgCommission += report.fgCommission;
      }
      return acc;
    },
    {
      invitations: 0,
      published: 0,
      archived: 0,
      draft: 0,
      views: 0,
      rsvps: 0,
      attending: 0,
      declined: 0,
      tentative: 0,
      guests: 0,
      wishes: 0,
      deleted: deletedReports.length,
      revenue: 0,
      paidInvitations: 0,
      totalAdSpend: acquisitionExtras.totalAdSpend,
      totalFgCommission: 0,
      netRevenue: 0
    }
  );

  totals.netRevenue = totals.revenue - totals.totalAdSpend - totals.totalFgCommission;

  return {
    generatedAt: now.toISOString(),
    schemaMissingPurchasePrice,
    schemaMissingAcquisition: schemaMissingAcqCols || acquisitionExtras.schemaMissingAcquisitionTables,
    totals,
    reports: activeReports,
    deletedReports
  };
}

export interface SlugReportDetailOptions {
  includeAnalytics?: boolean;
  includeViewCount?: boolean;
  includeRsvps?: boolean;
  includeSentInvitations?: boolean;
}

export async function getSlugReportDetail(
  slug: string,
  now = new Date(),
  options: SlugReportDetailOptions = {}
): Promise<SlugReportDetail | null> {
  const {
    includeAnalytics = true,
    includeViewCount = true,
    includeRsvps = true,
    includeSentInvitations = true
  } = options;

  const { data: wedding, error: weddingError } = await supabase
    .from('weddings')
    .select('*')
    .eq('slug', slug)
    .is('deleted_at', null)
    .maybeSingle();

  if (weddingError) throw weddingError;
  if (!wedding) return null;

  const needsAdmin = includeAnalytics || includeViewCount || includeSentInvitations;
  const adminSupabase = needsAdmin ? await getSupabaseAdmin() : null;

  let schemaMissingGuestEvents = false;

  const fetchReportRsvps = async (): Promise<any[]> => {
    if (!includeRsvps) return [];
    const { data, error } = await supabase
      .from('rsvps')
      .select('id, guest_name, attendance_status, guest_count, event_group, message, created_at')
      .eq('wedding_id', wedding.id)
      .order('created_at', { ascending: false })
      .limit(1000);
    if (error && isMissingColumnError(error, ['event_group'])) {
      const retry = await supabase
        .from('rsvps')
        .select('id, guest_name, attendance_status, guest_count, message, created_at')
        .eq('wedding_id', wedding.id)
        .order('created_at', { ascending: false })
        .limit(1000);
      return retry.data || [];
    }
    return data || [];
  };

  const fetchAllSentGuests = async (): Promise<{ data: any[]; missingEventCols: boolean }> => {
    if (!includeSentInvitations || !adminSupabase) return { data: [], missingEventCols: false };
    try {
      const rows = await fetchAllRows<any>(
        (from, to) =>
          adminSupabase
            .from('sent_invitations')
            .select('id, guest_name, phone, event_group, sent_at, opened_at, last_opened_at, open_count, created_at')
            .eq('wedding_id', wedding.id)
            .order('created_at', { ascending: false })
            .range(from, to),
        1000,
        20
      );
      return { data: rows, missingEventCols: false };
    } catch (error) {
      if (isMissingColumnError(error, ['sent_at'])) {
        try {
          const rows = await fetchAllRows<any>(
            (from, to) =>
              adminSupabase
                .from('sent_invitations')
                .select('id, guest_name, phone, event_group, opened_at, last_opened_at, open_count, created_at')
                .eq('wedding_id', wedding.id)
                .order('created_at', { ascending: false })
                .range(from, to),
            1000,
            20
          );
          return { data: rows, missingEventCols: false };
        } catch (innerErr) {
          if (!isMissingColumnError(innerErr, ['event_group'])) throw innerErr;
        }
      } else if (!isMissingColumnError(error, ['event_group'])) {
        throw error;
      }
      const fallbackRows = await fetchAllRows<any>(
        (from, to) =>
          adminSupabase
            .from('sent_invitations')
            .select('id, guest_name, phone, opened_at, last_opened_at, open_count, created_at')
            .eq('wedding_id', wedding.id)
            .order('created_at', { ascending: false })
            .range(from, to),
        1000,
        20
      );
      return { data: fallbackRows, missingEventCols: true };
    }
  };

  const [initialSettingsRes, domainsRes, eventsRes, galleryRes, giftsRes, rsvps] = await Promise.all([
    supabase
      .from('invitation_settings')
      .select('rsvp_enabled, music_enabled, countdown_enabled, gallery_enabled, wishes_enabled, gift_enabled, view_counter_enabled, maintenance_mode, expiration_date, password_protection_enabled, access_password, double_event_enabled, private_guest_only, sections, theme_config, wa_templates')
      .eq('wedding_id', wedding.id)
      .maybeSingle(),
    supabase
      .from('custom_domains')
      .select('domain, status')
      .eq('wedding_id', wedding.id)
      .eq('status', 'active')
      .maybeSingle(),
    supabase
      .from('wedding_events')
      .select('event_name, event_date, start_time, end_time, venue_name, venue_address, maps_url')
      .eq('wedding_id', wedding.id)
      .order('sort_order', { ascending: true }),
    supabase
      .from('gallery_images')
      .select('image_url, sort_order')
      .eq('wedding_id', wedding.id)
      .order('sort_order', { ascending: true }),
    supabase
      .from('gift_accounts')
      .select('bank_name, account_number, account_name, qris_url')
      .eq('wedding_id', wedding.id)
      .order('sort_order', { ascending: true }),
    fetchReportRsvps()
  ]);

  let settingsRes = initialSettingsRes as any;
  if (settingsRes.error && isMissingColumnError(settingsRes.error, ['double_event_enabled', 'private_guest_only'])) {
    schemaMissingGuestEvents = true;
    settingsRes = await supabase
      .from('invitation_settings')
      .select('rsvp_enabled, music_enabled, countdown_enabled, gallery_enabled, wishes_enabled, gift_enabled, view_counter_enabled, maintenance_mode, expiration_date, password_protection_enabled, access_password, sections, theme_config, wa_templates')
      .eq('wedding_id', wedding.id)
      .maybeSingle();
  }

  const emptyCountRes = { data: [] as any[], count: 0 };

  const fetchBreakdownOrFallback = async (): Promise<{
    rpcBreakdown: any | null;
    trackedEvents: any[];
    totalEventsCount: number;
    viewsBreakdown: any[];
    headViewCount: number | null;
  }> => {
    if (!adminSupabase) {
      return { rpcBreakdown: null, trackedEvents: [], totalEventsCount: 0, viewsBreakdown: [], headViewCount: null };
    }

    if (!includeAnalytics) {
      if (!includeViewCount) {
        return { rpcBreakdown: null, trackedEvents: [], totalEventsCount: 0, viewsBreakdown: [], headViewCount: 0 };
      }
      const { count } = await adminSupabase
        .from('invitation_views')
        .select('id', { count: 'exact', head: true })
        .eq('wedding_id', wedding.id);
      return { rpcBreakdown: null, trackedEvents: [], totalEventsCount: 0, viewsBreakdown: [], headViewCount: Number(count || 0) };
    }

    const { data: rpcData, error: rpcErr } = await adminSupabase.rpc('get_wedding_analytics_breakdown', {
      p_wedding_id: wedding.id
    });
    if (!rpcErr && rpcData && typeof rpcData === 'object') {
      return {
        rpcBreakdown: rpcData,
        trackedEvents: [],
        totalEventsCount: Number((rpcData as any).totalEvents || 0),
        viewsBreakdown: [],
        headViewCount: Number((rpcData as any).totalViews || 0)
      };
    }
    if (rpcErr && !isMissingRpcError(rpcErr, ['get_wedding_analytics_breakdown'])) {
      console.warn('[DashboardReport] get_wedding_analytics_breakdown warning:', rpcErr.message);
    }

    const [evRes, vwRes] = await Promise.all([
      adminSupabase
        .from('invitation_events')
        .select('event_type', { count: 'exact' })
        .eq('wedding_id', wedding.id)
        .limit(5000),
      adminSupabase
        .from('invitation_views')
        .select('device_type, browser')
        .eq('wedding_id', wedding.id)
        .limit(5000)
    ]);

    return {
      rpcBreakdown: null,
      trackedEvents: evRes.data || [],
      totalEventsCount: evRes.count ?? (evRes.data || []).length,
      viewsBreakdown: vwRes.data || [],
      headViewCount: null
    };
  };

  const [
    viewsRes,
    sentGuestsResult,
    analyticsAgg
  ] = await Promise.all([
    includeAnalytics && adminSupabase
      ? adminSupabase
          .from('invitation_views')
          .select('id, guest_name, device_type, os, browser, city, country, referrer, created_at', { count: 'exact' })
          .eq('wedding_id', wedding.id)
          .order('created_at', { ascending: false })
          .limit(10)
      : Promise.resolve(emptyCountRes),
    fetchAllSentGuests(),
    fetchBreakdownOrFallback()
  ]);

  if (sentGuestsResult.missingEventCols) {
    schemaMissingGuestEvents = true;
  }

  const recentViews = viewsRes.data || [];
  const rawGuests: any[] = sentGuestsResult.data || [];
  const totalViewsCount = analyticsAgg.headViewCount ?? viewsRes.count ?? recentViews.length;
  const totalEventsCount = analyticsAgg.totalEventsCount;
  const rpcBreakdown = analyticsAgg.rpcBreakdown;
  const trackedEvents = analyticsAgg.trackedEvents;
  const viewsBreakdown = analyticsAgg.viewsBreakdown;

  if (settingsRes.error) throw settingsRes.error;
  if (domainsRes.error) throw domainsRes.error;
  if (eventsRes.error) throw eventsRes.error;
  if (galleryRes.error) throw galleryRes.error;
  if (giftsRes.error) throw giftsRes.error;

  const settings = settingsRes.data as any;
  const assets = settings?.theme_config?.assets || {};
  const content = settings?.theme_config?.content || {};
  const waTemplates = settings?.wa_templates || { "Formal": "", "Teman": "", "Keluarga": "" };
  const sentInvitations = rawGuests.map((g) => ({
    id: g.id,
    guestName: decodeHtmlEntities(g.guest_name),
    phone: g.phone || '',
    eventGroup: normalizeEventGroup(g.event_group),
    sentAt: g.sent_at || null,
    openedAt: g.opened_at || null,
    lastOpenedAt: g.last_opened_at || null,
    openCount: Number(g.open_count || 0),
    createdAt: g.created_at
  }));
  const guestGroupByKey = new Map<string, GuestEventGroup>();
  for (const g of sentInvitations) {
    const key = normalizeGuestNameKey(g.guestName);
    if (key && !guestGroupByKey.has(key)) {
      guestGroupByKey.set(key, g.eventGroup);
    }
  }
  const isExpired = Boolean(settings?.expiration_date && new Date(settings.expiration_date) < now);
  const attendingCount = rsvps.filter((item) => item.attendance_status === 'attending').length;
  const declinedCount = rsvps.filter((item) => item.attendance_status === 'declined').length;
  const tentativeCount = rsvps.filter((item) => item.attendance_status === 'tentative').length;
  const guestCount = rsvps.reduce((total, item) => total + Number(item.guest_count || 0), 0);
  const wishesCount = rsvps.filter((item) => item.message).length;
  const latestRsvpAt = rsvps[0]?.created_at || null;

  const recentVisitors = recentViews.map(v => ({
    guestName: v.guest_name ? decodeHtmlEntities(v.guest_name) : null,
    deviceType: v.device_type || 'mobile',
    os: v.os || 'Unknown',
    browser: (v.browser && v.browser !== 'Other' ? v.browser : null) || 'Unknown',
    city: v.city || null,
    country: v.country || null,
    createdAt: v.created_at
  }));

  const evCounts = (rpcBreakdown?.events && typeof rpcBreakdown.events === 'object') ? rpcBreakdown.events : null;

  let openCoverCount = Number(evCounts?.open_cover || 0);
  let clickMapsCount = Number(evCounts?.click_maps || 0);
  let clickCalendarCount = Number(evCounts?.click_calendar || 0);
  let copyGiftCount = Number(evCounts?.copy_gift || 0);
  let playMusicCount = Number(evCounts?.play_music || 0);
  let pauseMusicCount = Number(evCounts?.pause_music || 0);
  let playVideoCount = Number(evCounts?.play_video || 0);
  let viewGalleryCount = Number(evCounts?.view_gallery || 0);
  let clickRsvpCount = Number(evCounts?.click_rsvp || 0);
  let clickWishesCount = Number(evCounts?.click_wishes || 0);
  let clickParticipantCount = Number(evCounts?.click_participant || 0);
  let clickCoupleInstagramCount = Number(evCounts?.click_couple_instagram || 0);
  let clickVendorWhatsAppCount = Number(evCounts?.click_vendor_whatsapp || 0);
  let clickVendorInstagramCount = Number(evCounts?.click_vendor_instagram || 0);
  let clickVendorSiteCount = Number(evCounts?.click_vendor_site || 0);

  if (!evCounts) {
    for (const ev of trackedEvents) {
      if (ev.event_type === 'open_cover') openCoverCount++;
      else if (ev.event_type === 'click_maps') clickMapsCount++;
      else if (ev.event_type === 'click_calendar') clickCalendarCount++;
      else if (ev.event_type === 'copy_gift') copyGiftCount++;
      else if (ev.event_type === 'play_music') playMusicCount++;
      else if (ev.event_type === 'pause_music') pauseMusicCount++;
      else if (ev.event_type === 'play_video') playVideoCount++;
      else if (ev.event_type === 'view_gallery') viewGalleryCount++;
      else if (ev.event_type === 'click_rsvp') clickRsvpCount++;
      else if (ev.event_type === 'click_wishes') clickWishesCount++;
      else if (ev.event_type === 'click_participant') clickParticipantCount++;
      else if (ev.event_type === 'click_couple_instagram') clickCoupleInstagramCount++;
      else if (ev.event_type === 'click_vendor_whatsapp') clickVendorWhatsAppCount++;
      else if (ev.event_type === 'click_vendor_instagram') clickVendorInstagramCount++;
      else if (ev.event_type === 'click_vendor_site') clickVendorSiteCount++;
    }
  }

  let mobileCount = Number(rpcBreakdown?.devices?.mobile || 0);
  let desktopCount = Number(rpcBreakdown?.devices?.desktop || 0);
  let tabletCount = Number(rpcBreakdown?.devices?.tablet || 0);
  const browserMap = new Map<string, number>();

  if (rpcBreakdown?.browsers && typeof rpcBreakdown.browsers === 'object') {
    for (const [b, cnt] of Object.entries(rpcBreakdown.browsers)) {
      const label = b && b !== 'Other' ? b : 'Other';
      browserMap.set(label, (browserMap.get(label) || 0) + Number(cnt || 0));
    }
  } else {
    for (const v of viewsBreakdown) {
      const dt = (v.device_type || 'mobile').toLowerCase();
      if (dt === 'desktop') desktopCount++;
      else if (dt === 'tablet') tabletCount++;
      else mobileCount++;

      const b = (v.browser && v.browser !== 'Other' ? v.browser : null) || 'Other';
      browserMap.set(b, (browserMap.get(b) || 0) + 1);
    }
  }

  const deviceStats = computeDeviceStats(mobileCount, desktopCount, tabletCount, totalViewsCount);

  const browserStats = Array.from(browserMap.entries())
    .map(([browser, count]) => ({
      browser,
      count,
      percent: totalViewsCount > 0 ? Math.round((count / totalViewsCount) * 100) : 0
    }))
    .sort((a, b) => b.count - a.count);

  const vendorLeads = clickVendorWhatsAppCount + clickVendorInstagramCount + clickVendorSiteCount;

  const analytics = {
    totalViews: totalViewsCount,
    totalEvents: totalEventsCount,
    totalActivities: totalViewsCount + totalEventsCount,
    totalIdentifiedGuests: 0,
    deviceStats,
    browserStats,
    interactionStats: {
      openCover: openCoverCount,
      clickMaps: clickMapsCount,
      clickCalendar: clickCalendarCount,
      copyGift: copyGiftCount,
      playMusic: playMusicCount,
      pauseMusic: pauseMusicCount,
      playVideo: playVideoCount,
      viewGallery: viewGalleryCount,
      clickRsvp: clickRsvpCount,
      clickWishes: clickWishesCount,
      clickParticipant: clickParticipantCount,
      clickCoupleInstagram: clickCoupleInstagramCount,
      clickVendorWhatsApp: clickVendorWhatsAppCount,
      clickVendorInstagram: clickVendorInstagramCount,
      clickVendorSite: clickVendorSiteCount,
      vendorLeads,
      totalInteractions: totalEventsCount
    },
    recentVisitors,
    allVisitors: recentViews,
    allEvents: []
  };

  const dailyViews: { date: string; count: number }[] = [];

  const coupleName = formatCoupleName(wedding);

  const purchasePrice =
    (wedding as any).purchase_price !== null &&
    (wedding as any).purchase_price !== undefined &&
    Number.isFinite(Number((wedding as any).purchase_price))
      ? Number((wedding as any).purchase_price)
      : null;

  const summary: SlugReport = {
    weddingId: wedding.id,
    slug: wedding.slug,
    coupleName,
    weddingDate: wedding.wedding_date,
    status: wedding.status,
    template: wedding.template,
    purchasePrice,
    acquisitionChannel: (wedding as any).acquisition_channel || null,
    acquisitionPlatform: (wedding as any).acquisition_platform || null,
    fgPartnerId: (wedding as any).fg_partner_id || null,
    fgPartnerName: null,
    fgCommission: Number((wedding as any).fg_commission || 0),
    acquisitionCampaign: (wedding as any).acquisition_campaign || null,
    customDomain: (domainsRes.data as any)?.domain || null,
    isMaintenance: Boolean(settings?.maintenance_mode),
    isExpired,
    passwordProtected: Boolean(settings?.password_protection_enabled),
    doubleEventEnabled: Boolean(settings?.double_event_enabled),
    privateGuestOnly: Boolean(settings?.private_guest_only),
    clientClaimed: Boolean((wedding as any).client_password_hash),
    sentInvitationCount: sentInvitations.length,
    dashboardStatus: resolveDashboardStatus(
      Boolean((wedding as any).client_password_hash),
      sentInvitations.length
    ),
    viewCount: totalViewsCount,
    rsvpCount: rsvps.length,
    attendingCount,
    declinedCount,
    tentativeCount,
    guestCount,
    wishesCount,
    latestRsvpAt,
    createdAt: wedding.created_at,
    deletedAt: wedding.deleted_at,
    deletedBy: wedding.deleted_by
  };

  return {
    generatedAt: now.toISOString(),
    schemaMissingGuestEvents,
    summary,
    wedding: {
      id: wedding.id,
      slug: wedding.slug,
      brideName: wedding.bride_name,
      groomName: wedding.groom_name,
      brideFullName: wedding.bride_full_name,
      groomFullName: wedding.groom_full_name,
      weddingDate: wedding.wedding_date,
      venueName: wedding.venue_name,
      venueAddress: wedding.venue_address,
      mapsUrl: wedding.maps_url,
      musicUrl: wedding.music_url,
      story: Array.isArray(wedding.story) ? wedding.story : [],
      template: wedding.template,
      status: wedding.status,
      purchasePrice,
      acquisitionChannel: (wedding as any).acquisition_channel || null,
      acquisitionPlatform: (wedding as any).acquisition_platform || null,
      fgPartnerId: (wedding as any).fg_partner_id || null,
      fgPartnerName: null,
      fgCommission: Number((wedding as any).fg_commission || 0),
      acquisitionCampaign: (wedding as any).acquisition_campaign || null,
      createdAt: wedding.created_at,
      updatedAt: wedding.updated_at
    },
    settings: settings ? {
      rsvpEnabled: Boolean(settings.rsvp_enabled),
      musicEnabled: Boolean(settings.music_enabled),
      countdownEnabled: Boolean(settings.countdown_enabled),
      galleryEnabled: Boolean(settings.gallery_enabled),
      wishesEnabled: Boolean(settings.wishes_enabled),
      giftEnabled: Boolean(settings.gift_enabled),
      storyEnabled: settings.sections?.story !== false,
      viewCounterEnabled: Boolean(settings.view_counter_enabled),
      maintenanceMode: Boolean(settings.maintenance_mode),
      videoEnabled: settings.sections?.video !== false,
      heroVideoEnabled: typeof settings.sections?.heroVideoEnabled === 'boolean'
        ? settings.sections.heroVideoEnabled
        : Boolean(typeof assets.heroVideo === 'string' && assets.heroVideo.trim()),
      coverSlideshowEnabled: typeof settings.sections?.coverSlideshowEnabled === 'boolean'
        ? settings.sections.coverSlideshowEnabled
        : (Array.isArray(assets.coverSliderImages) && assets.coverSliderImages.length > 0),
      introAnimationEnabled: settings.sections?.introAnimation !== false,
      expirationDate: settings.expiration_date,
      passwordProtectionEnabled: Boolean(settings.password_protection_enabled),
      accessPassword: settings.access_password || '',
      doubleEventEnabled: Boolean(settings.double_event_enabled),
      privateGuestOnly: Boolean(settings.private_guest_only),
      hideGuestWithoutTo: Boolean(settings.sections?.hideGuestWithoutTo),
      customCss: settings.theme_config?.customCss || '',
      assets: {
        heroVideo: assets.heroVideo || '',
        heroImage: assets.coverImage || assets.heroImage || '',
        ogImage: assets.ogImage || '',
        brideImage: assets.brideImage || '',
        groomImage: assets.groomImage || '',
        logoImage: assets.logoImage || '',
        fgLogoImage: assets.fgLogoImage || '',
        closingImage: assets.closingImage || '',
        eventImage: assets.eventImage || '',
        rsvpImage: assets.rsvpImage || '',
        countdownImage: assets.countdownImage || '',
        sliderImages: Array.isArray(assets.sliderImages) ? assets.sliderImages : [],
        coverSliderImages: Array.isArray(assets.coverSliderImages) ? assets.coverSliderImages : []
      },
      content: {
        ...content,
        instagramUrl: content.instagramUrl || '',
        groomInstagramUrl: content.groomInstagramUrl || '',
        brideInstagramUrl: content.brideInstagramUrl || '',
        groomFatherName: content.groomFatherName || '',
        groomMotherName: content.groomMotherName || '',
        groomChildNumber: content.groomChildNumber || '',
        groomAddress: content.groomAddress || '',
        brideFatherName: content.brideFatherName || '',
        brideMotherName: content.brideMotherName || '',
        brideChildNumber: content.brideChildNumber || '',
        brideAddress: content.brideAddress || '',
        parentDeceasedStyle: normalizeParentDeceasedStyle(content.parentDeceasedStyle),
        giftDescription: content.giftDescription || '',
        rsvpDescription: content.rsvpDescription || '',
        rsvpMaxGuests: content.rsvpMaxGuests ?? '',
        thankYouMessage: content.closingMessage || '',
        heroEyebrow: content.heroEyebrow || '',
        introVerse: content.verse || '',
        introVerseSource: content.verseSource || '',
        introVerseSecondary: content.secondVerse || '',
        introVerseSecondarySource: content.secondVerseSource || '',
        waTemplateReligion: content.waTemplateReligion || 'auto',
        fgLogoLabel: content.fgLogoLabel || '',
        fgLogoLinkUrl: content.fgLogoLinkUrl || '',
        fgLogoColorMode: content.fgLogoColorMode === 'white' ? 'white' : 'original'
      }
    } : null,
    galleryImages: ((galleryRes.data || []) as any[]).map((image) => ({
      imageUrl: image.image_url,
      sortOrder: Number(image.sort_order || 0)
    })),
    events: ((eventsRes.data || []) as any[]).map((event) => ({
      name: event.event_name,
      date: event.event_date,
      startTime: event.start_time,
      endTime: event.end_time,
      venueName: event.venue_name,
      venueAddress: event.venue_address,
      mapsUrl: event.maps_url
    })),
    gifts: ((giftsRes.data || []) as any[]).map((gift) => ({
      bankName: gift.bank_name,
      accountNumber: gift.account_number,
      accountName: gift.account_name,
      hasQris: Boolean(gift.qris_url),
      qrisUrl: gift.qris_url || ''
    })),
    rsvps: rsvps.map((rsvp) => {
      const decodedName = decodeHtmlEntities(rsvp.guest_name);
      const rawGroup = (rsvp as any).event_group;
      const doubleEnabled = Boolean(settings?.double_event_enabled);
      const inferredGroup = doubleEnabled
        ? (rawGroup
            ? normalizeEventGroup(rawGroup)
            : (guestGroupByKey.get(normalizeGuestNameKey(decodedName)) || 'event_a'))
        : (rawGroup ? normalizeEventGroup(rawGroup) : null);
      return {
        id: rsvp.id,
        guestName: decodedName,
        attendanceStatus: rsvp.attendance_status,
        guestCount: Number(rsvp.guest_count || 0),
        eventGroup: inferredGroup,
        message: decodeHtmlEntities(rsvp.message),
        createdAt: rsvp.created_at
      };
    }),
    sentInvitations,
    waTemplates,
    dailyViews,
    analytics
  };
}

function formatCoupleName(wedding: {
  groom_name?: string | null;
  bride_name?: string | null;
  groom_full_name?: string | null;
  template?: string | null;
}): string {
  const groom = String(wedding.groom_name || '').trim();
  const bride = String(wedding.bride_name || '').trim();
  const isMetatah = Boolean(wedding.template?.includes('metatah'));
  if (groom && groom === bride) {
    return String(wedding.groom_full_name || groom).trim();
  }
  if (isMetatah && (groom.toLowerCase() === 'metatah' || groom.toLowerCase() === 'mepandes')) {
    return `Upacara ${groom} ${bride}`.trim();
  }
  return `${groom} & ${bride}`.trim();
}

function roundToTenth(numerator: number, denominator: number, scale = 100): number {
  if (!denominator || denominator <= 0) return 0;
  return Math.round((numerator / denominator) * scale * 10) / 10;
}

function computeDeviceStats(mobile: number, desktop: number, tablet: number, totalViews: number) {
  const safeTotal = totalViews > 0 ? totalViews : mobile + desktop + tablet;
  return {
    mobile,
    desktop,
    tablet,
    mobilePercent: safeTotal > 0 ? Math.round((mobile / safeTotal) * 100) : 0,
    desktopPercent: safeTotal > 0 ? Math.round((desktop / safeTotal) * 100) : 0,
    tabletPercent: safeTotal > 0 ? Math.round((tablet / safeTotal) * 100) : 0
  };
}

export function parseOverviewDays(raw?: number | string | null): 0 | 1 | 7 | 30 | 90 {
  if (raw === 0 || raw === '0' || raw === 'all') return 0;
  if (raw === 1 || raw === '1' || raw === 'today') return 1;
  const parsed = typeof raw === 'number' ? raw : Number.parseInt(String(raw || ''), 10);
  if (parsed === 1 || parsed === 7 || parsed === 30 || parsed === 90) return parsed;
  return 30;
}

/**
 * Computes platform-wide template performance, RSVP sentiment, inventory health,
 * and slug leaderboards directly from already-loaded active invitation reports.
 */
export function buildPlatformInsightsSummary(
  reports: SlugReport[],
  totals: DashboardReport['totals']
): PlatformInsightsSummary {
  const templateBuckets = new Map<string, PlatformTemplateStat>();

  let liveAccessible = 0;
  let maintenanceCount = 0;
  let expiredCount = 0;
  let passwordCount = 0;
  let doubleEventCount = 0;
  let privateGuestCount = 0;
  let customDomainCount = 0;

  for (const r of reports) {
    if (r.isMaintenance) maintenanceCount += 1;
    if (r.isExpired) expiredCount += 1;
    if (r.passwordProtected) passwordCount += 1;
    if (r.doubleEventEnabled) doubleEventCount += 1;
    if (r.privateGuestOnly) privateGuestCount += 1;
    if (r.customDomain) customDomainCount += 1;
    if (r.status === 'published' && !r.isMaintenance && !r.isExpired) liveAccessible += 1;

    const templateKey = String(r.template || 'noir').trim().toLowerCase() || 'noir';
    let bucket = templateBuckets.get(templateKey);
    if (!bucket) {
      bucket = {
        template: templateKey,
        label: templateKey.replace(/-/g, ' '),
        count: 0,
        newOrders: 0,
        activeInPeriodCount: 0,
        publishedCount: 0,
        paidCount: 0,
        revenue: 0,
        revenueSharePercent: 0,
        views: 0,
        viewsSharePercent: 0,
        avgViews: 0,
        rsvps: 0,
        attending: 0,
        guests: 0,
        wishes: 0,
        rsvpRatePercent: 0
      };
      templateBuckets.set(templateKey, bucket);
    }

    bucket.count += 1;
    bucket.newOrders += 1;
    if (r.viewCount > 0 || r.rsvpCount > 0) bucket.activeInPeriodCount += 1;
    if (r.status === 'published') bucket.publishedCount += 1;
    if (r.purchasePrice && r.purchasePrice > 0) {
      bucket.paidCount += 1;
      bucket.revenue += r.purchasePrice;
    }
    bucket.views += r.viewCount;
    bucket.rsvps += r.rsvpCount;
    bucket.attending += r.attendingCount;
    bucket.guests += r.guestCount;
    bucket.wishes += r.wishesCount;
  }

  const templatePerformance = Array.from(templateBuckets.values())
    .map((item) => ({
      ...item,
      revenueSharePercent: roundToTenth(item.revenue, totals.revenue),
      viewsSharePercent: roundToTenth(item.views, totals.views),
      avgViews: item.count > 0 ? Math.round(item.views / item.count) : 0,
      rsvpRatePercent: roundToTenth(item.rsvps, item.views)
    }))
    .sort((a, b) => (b.views !== a.views ? b.views - a.views : b.count - a.count));

  const toLeaderboardItem = (r: SlugReport): PlatformLeaderboardItem => ({
    weddingId: r.weddingId,
    slug: r.slug,
    coupleName: r.coupleName,
    template: r.template || 'noir',
    status: r.status,
    viewCount: r.viewCount,
    rsvpCount: r.rsvpCount,
    attendingCount: r.attendingCount,
    guestCount: r.guestCount,
    wishesCount: r.wishesCount,
    conversionPercent: roundToTenth(r.rsvpCount, r.viewCount),
    acquisitionChannel: r.acquisitionChannel || null,
    purchasePrice: r.purchasePrice ?? null
  });

  const topByViews = [...reports]
    .sort((a, b) => (b.viewCount !== a.viewCount ? b.viewCount - a.viewCount : b.rsvpCount - a.rsvpCount))
    .slice(0, 8)
    .map(toLeaderboardItem);

  const topByRsvps = [...reports]
    .sort((a, b) => (b.rsvpCount !== a.rsvpCount ? b.rsvpCount - a.rsvpCount : b.viewCount - a.viewCount))
    .slice(0, 8)
    .map(toLeaderboardItem);

  return {
    templatePerformance,
    rsvpStats: {
      totalRsvps: totals.rsvps,
      attending: totals.attending,
      declined: totals.declined,
      tentative: totals.tentative,
      attendingPercent: roundToTenth(totals.attending, totals.rsvps),
      declinedPercent: roundToTenth(totals.declined, totals.rsvps),
      tentativePercent: roundToTenth(totals.tentative, totals.rsvps),
      totalGuests: totals.guests,
      avgGuestsPerRsvp: totals.rsvps > 0 ? Math.round((totals.guests / totals.rsvps) * 10) / 10 : 0,
      wishesCount: totals.wishes,
      wishesRatePercent: roundToTenth(totals.wishes, totals.rsvps),
      viewToRsvpRatePercent: roundToTenth(totals.rsvps, totals.views),
      avgViewsPerSlug: totals.invitations > 0 ? Math.round(totals.views / totals.invitations) : 0
    },
    inventoryHealth: {
      total: totals.invitations,
      published: totals.published,
      draft: totals.draft,
      archived: totals.archived,
      liveAccessible,
      maintenanceCount,
      expiredCount,
      passwordCount,
      doubleEventCount,
      privateGuestCount,
      customDomainCount
    },
    topByViews,
    topByRsvps
  };
}

function buildFeatureInteractions(eventsMap: Record<string, number>, totalViews: number) {
  return Object.entries(ANALYTICS_EVENT_CONFIG)
    .filter(([eventType]) => eventType !== 'page_view' && !VENDOR_EVENT_TYPE_SET.has(eventType))
    .map(([eventType, meta]) => {
      const count = Number(eventsMap[eventType] || 0);
      return {
        eventType,
        label: meta.exportLabel || meta.label,
        icon: meta.icon,
        categoryLabel: meta.categoryLabel,
        count,
        percentOfViews: roundToTenth(count, totalViews)
      };
    })
    .filter((item) => item.count > 0 || ['open_cover', 'click_rsvp', 'copy_gift', 'click_maps', 'view_gallery', 'play_music'].includes(item.eventType))
    .sort((a, b) => b.count - a.count);
}

function formatWitaShortDate(dateStr: string, includeYear = false): string {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agt', 'Sep', 'Okt', 'Nov', 'Des'];
  const monthIdx = Number.parseInt(parts[1], 10) - 1;
  const day = Number.parseInt(parts[2], 10);
  const base = `${day} ${monthNames[monthIdx] || parts[1]}`;
  return includeYear ? `${base} ${parts[0]}` : base;
}

function isValidYmd(ymd: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return false;
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function shiftYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

/**
 * Validates and resolves preset (`7d`, `30d`, `90d`, `all`) or custom WITA date range filters.
 * Throws on invalid custom date inputs so API routes can return HTTP 400 cleanly.
 */
export function resolveOverviewPeriodFilter(input?: {
  days?: number | string | null;
  preset?: string | null;
  start?: string | null;
  end?: string | null;
  nowMs?: number;
}): OverviewPeriodFilter {
  const nowMs = typeof input?.nowMs === 'number' ? input.nowMs : Date.now();
  const todayWita = toMakassarDateKey(new Date(nowMs));
  const rawPreset = String(input?.preset || '').trim().toLowerCase();
  const rawStart = String(input?.start || '').trim();
  const rawEnd = String(input?.end || '').trim();
  const isCustomRequest = rawPreset === 'custom' || Boolean(rawStart || rawEnd);

  if (isCustomRequest) {
    if (rawStart && !isValidYmd(rawStart)) {
      throw new Error('Format tanggal mulai tidak valid (gunakan YYYY-MM-DD).');
    }
    if (rawEnd && !isValidYmd(rawEnd)) {
      throw new Error('Format tanggal selesai tidak valid (gunakan YYYY-MM-DD).');
    }

    let startDate = rawStart || rawEnd || todayWita;
    let endDate = rawEnd || (rawStart ? todayWita : startDate);
    if (startDate > endDate) {
      [startDate, endDate] = [endDate, startDate];
    }

    const sinceMs = new Date(`${startDate}T00:00:00.000+08:00`).getTime();
    const untilMs = new Date(`${endDate}T00:00:00.000+08:00`).getTime() + 86_400_000;
    const spanDays = Math.max(1, Math.round((untilMs - sinceMs) / 86_400_000));
    if (spanDays > 366) {
      throw new Error('Rentang custom maksimal 366 hari. Gunakan opsi "Semua" untuk seluruh periode.');
    }

    const label =
      startDate === endDate
        ? formatWitaShortDate(startDate, true)
        : `${formatWitaShortDate(startDate, startDate.slice(0, 4) !== endDate.slice(0, 4))} – ${formatWitaShortDate(endDate, true)}`;

    return {
      preset: 'custom',
      days: spanDays,
      isCustom: true,
      seriesGranularity: spanDays === 1 ? 'hour' : 'day',
      startDate,
      endDate,
      sinceIso: new Date(sinceMs).toISOString(),
      untilIso: new Date(untilMs).toISOString(),
      label
    };
  }

  const presetDaysMap: Record<string, 0 | 1 | 7 | 30 | 90> = {
    today: 1,
    '1d': 1,
    '7d': 7,
    '30d': 30,
    '90d': 90,
    all: 0
  };
  const days = rawPreset && Object.prototype.hasOwnProperty.call(presetDaysMap, rawPreset)
    ? presetDaysMap[rawPreset]
    : parseOverviewDays(input?.days);

  if (days === 0) {
    return {
      preset: 'all',
      days: 0,
      isCustom: false,
      seriesGranularity: 'day',
      startDate: null,
      endDate: null,
      sinceIso: null,
      untilIso: null,
      label: 'Semua Waktu'
    };
  }

  const endDate = todayWita;
  const startDate = shiftYmd(endDate, -(days - 1));
  const sinceMs = new Date(`${startDate}T00:00:00.000+08:00`).getTime();
  const untilMs = new Date(`${endDate}T00:00:00.000+08:00`).getTime() + 86_400_000;

  return {
    preset: days === 1 ? 'today' : days === 7 ? '7d' : days === 90 ? '90d' : '30d',
    days,
    isCustom: false,
    seriesGranularity: days === 1 ? 'hour' : 'day',
    startDate,
    endDate,
    sinceIso: new Date(sinceMs).toISOString(),
    untilIso: new Date(untilMs).toISOString(),
    label: days === 1 ? `Hari Ini · ${formatWitaShortDate(todayWita)}` : `${days} Hari Terakhir`
  };
}

function mapLeaderboardFromSql(row: any): PlatformLeaderboardItem {
  const viewCount = Number(row?.view_count || 0);
  const rsvpCount = Number(row?.rsvp_count || 0);
  const template = String(row?.template || 'noir');
  return {
    weddingId: String(row?.wedding_id || ''),
    slug: String(row?.slug || ''),
    coupleName: formatCoupleName({
      groom_name: row?.groom_name,
      bride_name: row?.bride_name,
      groom_full_name: row?.groom_full_name,
      template
    }),
    template,
    status: String(row?.status || 'published'),
    viewCount,
    rsvpCount,
    attendingCount: Number(row?.attending_count || 0),
    guestCount: Number(row?.guest_count || 0),
    wishesCount: Number(row?.wishes_count || 0),
    conversionPercent: roundToTenth(rsvpCount, viewCount),
    acquisitionChannel: row?.acquisition_channel || null,
    purchasePrice: row?.purchase_price !== null && row?.purchase_price !== undefined ? Number(row.purchase_price) : null
  };
}

function buildOverviewFromRpcPayload(
  raw: any,
  period: OverviewPeriodFilter & { chartTruncated?: boolean },
  schemaFlags: { schemaMissingOverviewRpc: boolean; schemaMissingRangeRpc: boolean },
  fallbackCategoryData?: {
    rsvpStats: PlatformInsightsSummary['rsvpStats'];
    templatePerformance: PlatformTemplateStat[];
    topByViews: PlatformLeaderboardItem[];
    topByRsvps: PlatformLeaderboardItem[];
  }
): PlatformAnalyticsOverview {
  const totalViews = Number(raw?.totalViews || 0);
  const totalEvents = Number(raw?.totalEvents || 0);
  const totalRsvps = Number(raw?.totalRsvps || 0);
  const rawEvents: Record<string, number> = raw?.events && typeof raw.events === 'object' ? raw.events : {};

  const openCover = Number(rawEvents.open_cover || 0);
  const whatsapp = Number(rawEvents.click_vendor_whatsapp || 0);
  const instagram = Number(rawEvents.click_vendor_instagram || 0);
  const site = Number(rawEvents.click_vendor_site || 0);
  const fgLogo = Number(rawEvents.click_fg_logo || 0);
  const totalSenaddaLeads = whatsapp + instagram + site;
  const totalAllVendorClicks = totalSenaddaLeads + fgLogo;

  const featureInteractions = buildFeatureInteractions(rawEvents, totalViews);
  const keyInteractions = Object.entries(rawEvents).reduce((sum, [evType, cnt]) => {
    if (evType === 'page_view' || VENDOR_EVENT_TYPE_SET.has(evType)) return sum;
    return sum + Number(cnt || 0);
  }, 0);

  const mobileCount = Number(raw?.devices?.mobile || 0);
  const desktopCount = Number(raw?.devices?.desktop || 0);
  const tabletCount = Number(raw?.devices?.tablet || 0);
  const deviceStats = computeDeviceStats(mobileCount, desktopCount, tabletCount, totalViews);

  const rawBrowsers = Array.isArray(raw?.browsers) ? raw.browsers : [];
  const browserStats = rawBrowsers.map((b: any) => {
    const count = Number(b?.count || 0);
    return {
      browser: String(b?.browser || 'Other'),
      count,
      percent: Math.round(totalViews > 0 ? (count / totalViews) * 100 : 0)
    };
  });

  const topVendorSlugs = (Array.isArray(raw?.topVendorSlugs) ? raw.topVendorSlugs : []).map((s: any) => ({
    slug: String(s?.slug || ''),
    vendorClicks: Number(s?.vendorClicks || 0),
    waClicks: Number(s?.waClicks || 0),
    igClicks: Number(s?.igClicks || 0),
    siteClicks: Number(s?.siteClicks || 0),
    fgClicks: Number(s?.fgClicks || 0)
  }));

  const rawSeries = Array.isArray(raw?.dailySeries) ? raw.dailySeries : [];
  const seriesGranularity: 'day' | 'hour' =
    raw?.seriesGranularity === 'hour' ||
    (period.seriesGranularity === 'hour' && rawSeries.some((d: any) => String(d?.date || '').includes('T')))
      ? 'hour'
      : 'day';

  const dailySeries = rawSeries.map((d: any) => {
    const date = String(d?.date || '');
    const label = d?.label
      ? String(d.label)
      : seriesGranularity === 'hour' && date.includes('T')
        ? `${date.slice(11, 13)}:00`
        : formatWitaShortDate(date);
    return {
      date,
      label,
      views: Number(d?.views || 0),
      rsvps: Number(d?.rsvps || 0),
      vendorLeads: Number(d?.vendorLeads || 0)
    };
  });

  const resolvedPeriod = {
    ...period,
    seriesGranularity
  };

  if (fallbackCategoryData) {
    return {
      days: resolvedPeriod.days,
      seriesGranularity,
      period: resolvedPeriod,
      ...schemaFlags,
      totalViews,
      totalEvents,
      totalRsvps,
      funnel: {
        views: totalViews,
        openCover,
        openRatePercent: Math.min(100, roundToTenth(openCover, totalViews)),
        keyInteractions,
        rsvps: totalRsvps,
        rsvpRatePercent: roundToTenth(totalRsvps, totalViews)
      },
      vendorLeads: {
        whatsapp,
        instagram,
        site,
        fgLogo,
        totalSenaddaLeads,
        totalAllVendorClicks,
        leadsPer1kViews: roundToTenth(totalSenaddaLeads, totalViews, 1000)
      },
      featureInteractions,
      deviceStats,
      browserStats,
      topVendorSlugs,
      dailySeries,
      ...fallbackCategoryData
    };
  }

  const rawRsvpSum = raw?.rsvpSummary || {};
  const rsvpTotal = Number(rawRsvpSum.totalRsvps ?? totalRsvps);
  const attending = Number(rawRsvpSum.attending || 0);
  const declined = Number(rawRsvpSum.declined || 0);
  const tentative = Number(rawRsvpSum.tentative || 0);
  const totalGuests = Number(rawRsvpSum.totalGuests || 0);
  const wishesCount = Number(rawRsvpSum.wishesCount || 0);

  const rawTplRows = Array.isArray(raw?.templateRows) ? raw.templateRows : [];
  const totalTplRev = rawTplRows.reduce((s: number, r: any) => s + Number(r?.revenue || 0), 0);
  const totalTplViews = rawTplRows.reduce((s: number, r: any) => s + Number(r?.views || 0), 0);
  const totalSlugsCount = rawTplRows.reduce((s: number, r: any) => s + Number(r?.totalSlugs || 0), 0);

  const templatePerformance: PlatformTemplateStat[] = rawTplRows.map((item: any) => {
    const templateKey = String(item?.template || 'noir');
    const views = Number(item?.views || 0);
    const rsvps = Number(item?.rsvps || 0);
    const newOrders = Number(item?.newOrders || 0);
    const activeInPeriodCount = Number(item?.activeInPeriodCount || 0);
    const denom = activeInPeriodCount > 0 ? activeInPeriodCount : Number(item?.totalSlugs || 0);
    const revenue = Number(item?.revenue || 0);
    return {
      template: templateKey,
      label: templateKey.replace(/-/g, ' '),
      count: Number(item?.totalSlugs || 0),
      newOrders,
      activeInPeriodCount,
      publishedCount: Number(item?.publishedCount || 0),
      paidCount: newOrders,
      revenue,
      revenueSharePercent: roundToTenth(revenue, totalTplRev),
      views,
      viewsSharePercent: roundToTenth(views, totalTplViews),
      avgViews: denom > 0 ? Math.round(views / denom) : 0,
      rsvps,
      attending: Number(item?.attending || 0),
      guests: Number(item?.guests || 0),
      wishes: Number(item?.wishes || 0),
      rsvpRatePercent: roundToTenth(rsvps, views)
    };
  });

  const topByViews = (Array.isArray(raw?.topByViews) ? raw.topByViews : []).map(mapLeaderboardFromSql);
  const topByRsvps = (Array.isArray(raw?.topByRsvps) ? raw.topByRsvps : []).map(mapLeaderboardFromSql);

  return {
    days: resolvedPeriod.days,
    seriesGranularity,
    period: resolvedPeriod,
    ...schemaFlags,
    totalViews,
    totalEvents,
    totalRsvps,
    funnel: {
      views: totalViews,
      openCover,
      openRatePercent: Math.min(100, roundToTenth(openCover, totalViews)),
      keyInteractions,
      rsvps: totalRsvps,
      rsvpRatePercent: roundToTenth(totalRsvps, totalViews)
    },
    vendorLeads: {
      whatsapp,
      instagram,
      site,
      fgLogo,
      totalSenaddaLeads,
      totalAllVendorClicks,
      leadsPer1kViews: roundToTenth(totalSenaddaLeads, totalViews, 1000)
    },
    featureInteractions,
    deviceStats,
    browserStats,
    topVendorSlugs,
    dailySeries,
    rsvpStats: {
      totalRsvps: rsvpTotal,
      attending,
      declined,
      tentative,
      attendingPercent: roundToTenth(attending, rsvpTotal),
      declinedPercent: roundToTenth(declined, rsvpTotal),
      tentativePercent: roundToTenth(tentative, rsvpTotal),
      totalGuests,
      avgGuestsPerRsvp: rsvpTotal > 0 ? Math.round((totalGuests / rsvpTotal) * 10) / 10 : 0,
      wishesCount,
      wishesRatePercent: roundToTenth(wishesCount, rsvpTotal),
      viewToRsvpRatePercent: roundToTenth(rsvpTotal, totalViews),
      avgViewsPerSlug: totalSlugsCount > 0 ? Math.round(totalViews / totalSlugsCount) : 0
    },
    templatePerformance,
    topByViews,
    topByRsvps
  };
}

/**
 * Fallback period breakdown for Template Performance, RSVP sentiment, and Top Slugs
 * computed cleanly via existing get_wedding_view_counts RPC + bounded period RSVPs query.
 */
async function buildPeriodCategoryBreakdownFallback(
  adminSupabase: Awaited<ReturnType<typeof getSupabaseAdmin>>,
  period: OverviewPeriodFilter
) {
  const { data: weddingRows } = await adminSupabase
    .from('weddings')
    .select('id, slug, groom_name, bride_name, groom_full_name, template, status, purchase_price, acquisition_channel, created_at')
    .is('deleted_at', null);

  const weddings = (weddingRows || []) as any[];
  const weddingIds = weddings.map((w) => w.id).filter(Boolean);

  const [viewCountsByWedding, rsvpsRows] = await Promise.all([
    fetchWeddingViewCountsMap(adminSupabase, weddingIds, {
      startIso: period.sinceIso,
      endIso: period.untilIso
    }),
    fetchAllRows<any>((from, to) => {
      let q = adminSupabase
        .from('rsvps')
        .select('wedding_id, attendance_status, guest_count, message, created_at');
      if (period.sinceIso) q = q.gte('created_at', period.sinceIso);
      if (period.untilIso) q = q.lt('created_at', period.untilIso);
      return q.range(from, to) as any;
    }, 1000, 10)
  ]);

  const activeSet = new Set(weddingIds);
  const rsvpBucketByWedding = new Map<string, { rsvps: number; attending: number; declined: number; tentative: number; guests: number; wishes: number }>();

  let totalRsvps = 0;
  let totalAttending = 0;
  let totalDeclined = 0;
  let totalTentative = 0;
  let totalGuests = 0;
  let totalWishes = 0;
  let totalViews = 0;

  for (const cnt of viewCountsByWedding.values()) {
    totalViews += cnt;
  }

  for (const r of rsvpsRows) {
    if (!activeSet.has(r.wedding_id)) continue;
    let b = rsvpBucketByWedding.get(r.wedding_id);
    if (!b) {
      b = { rsvps: 0, attending: 0, declined: 0, tentative: 0, guests: 0, wishes: 0 };
      rsvpBucketByWedding.set(r.wedding_id, b);
    }
    const g = Number(r.guest_count || 0);
    b.rsvps += 1;
    b.guests += Number.isFinite(g) ? g : 0;
    totalRsvps += 1;
    totalGuests += Number.isFinite(g) ? g : 0;
    if (r.attendance_status === 'attending') { b.attending += 1; totalAttending += 1; }
    if (r.attendance_status === 'declined') { b.declined += 1; totalDeclined += 1; }
    if (r.attendance_status === 'tentative') { b.tentative += 1; totalTentative += 1; }
    if (r.message && String(r.message).trim()) { b.wishes += 1; totalWishes += 1; }
  }

  const sinceMs = period.sinceIso ? Date.parse(period.sinceIso) : null;
  const untilMs = period.untilIso ? Date.parse(period.untilIso) : null;

  const tplMap = new Map<string, PlatformTemplateStat>();
  const slugStats: PlatformLeaderboardItem[] = [];
  let totalOrderRev = 0;

  for (const w of weddings) {
    const tplKey = String(w.template || 'noir').trim().toLowerCase() || 'noir';
    const views = viewCountsByWedding.get(w.id) || 0;
    const rb = rsvpBucketByWedding.get(w.id) || { rsvps: 0, attending: 0, declined: 0, tentative: 0, guests: 0, wishes: 0 };
    const createdMs = w.created_at ? Date.parse(w.created_at) : 0;
    const inPeriodOrder =
      (sinceMs === null || createdMs >= sinceMs) &&
      (untilMs === null || createdMs < untilMs);
    const price = w.purchase_price !== null && w.purchase_price !== undefined ? Number(w.purchase_price) : 0;

    let tb = tplMap.get(tplKey);
    if (!tb) {
      tb = {
        template: tplKey,
        label: tplKey.replace(/-/g, ' '),
        count: 0,
        newOrders: 0,
        activeInPeriodCount: 0,
        publishedCount: 0,
        paidCount: 0,
        revenue: 0,
        revenueSharePercent: 0,
        views: 0,
        viewsSharePercent: 0,
        avgViews: 0,
        rsvps: 0,
        attending: 0,
        guests: 0,
        wishes: 0,
        rsvpRatePercent: 0
      };
      tplMap.set(tplKey, tb);
    }

    tb.count += 1;
    if (w.status === 'published') tb.publishedCount += 1;
    if (inPeriodOrder) {
      tb.newOrders += 1;
      if (price > 0) {
        tb.paidCount += 1;
        tb.revenue += price;
        totalOrderRev += price;
      }
    }
    if (views > 0 || rb.rsvps > 0) tb.activeInPeriodCount += 1;
    tb.views += views;
    tb.rsvps += rb.rsvps;
    tb.attending += rb.attending;
    tb.guests += rb.guests;
    tb.wishes += rb.wishes;

    if (views > 0 || rb.rsvps > 0) {
      slugStats.push({
        weddingId: w.id,
        slug: w.slug,
        coupleName: formatCoupleName(w),
        template: w.template || 'noir',
        status: w.status,
        viewCount: views,
        rsvpCount: rb.rsvps,
        attendingCount: rb.attending,
        guestCount: rb.guests,
        wishesCount: rb.wishes,
        conversionPercent: roundToTenth(rb.rsvps, views),
        acquisitionChannel: w.acquisition_channel || null,
        purchasePrice: price || null
      });
    }
  }

  const templatePerformance = Array.from(tplMap.values())
    .map((item) => {
      const denom = item.activeInPeriodCount > 0 ? item.activeInPeriodCount : item.count;
      return {
        ...item,
        revenueSharePercent: roundToTenth(item.revenue, totalOrderRev),
        viewsSharePercent: roundToTenth(item.views, totalViews),
        avgViews: denom > 0 ? Math.round(item.views / denom) : 0,
        rsvpRatePercent: roundToTenth(item.rsvps, item.views)
      };
    })
    .sort((a, b) => (b.views !== a.views ? b.views - a.views : b.newOrders - a.newOrders));

  const topByViews = [...slugStats]
    .sort((a, b) => (b.viewCount !== a.viewCount ? b.viewCount - a.viewCount : b.rsvpCount - a.rsvpCount))
    .slice(0, 8);
  const topByRsvps = [...slugStats]
    .sort((a, b) => (b.rsvpCount !== a.rsvpCount ? b.rsvpCount - a.rsvpCount : b.viewCount - a.viewCount))
    .slice(0, 8);

  return {
    activeSet,
    rsvpStats: {
      totalRsvps,
      attending: totalAttending,
      declined: totalDeclined,
      tentative: totalTentative,
      attendingPercent: roundToTenth(totalAttending, totalRsvps),
      declinedPercent: roundToTenth(totalDeclined, totalRsvps),
      tentativePercent: roundToTenth(totalTentative, totalRsvps),
      totalGuests,
      avgGuestsPerRsvp: totalRsvps > 0 ? Math.round((totalGuests / totalRsvps) * 10) / 10 : 0,
      wishesCount: totalWishes,
      wishesRatePercent: roundToTenth(totalWishes, totalRsvps),
      viewToRsvpRatePercent: roundToTenth(totalRsvps, totalViews),
      avgViewsPerSlug: weddings.length > 0 ? Math.round(totalViews / weddings.length) : 0
    },
    templatePerformance,
    topByViews,
    topByRsvps
  };
}

/**
 * Fallback WITA hourly breakdown for single-day windows when the 20261211 RPC is not yet deployed.
 */
async function buildHourlySeriesFallback(
  adminSupabase: Awaited<ReturnType<typeof getSupabaseAdmin>>,
  period: OverviewPeriodFilter,
  activeSetArg?: Set<string>,
  nowMs = Date.now()
) {
  if (!period.startDate || !period.sinceIso || !period.untilIso) {
    return [];
  }

  const vendorEvents = ['click_vendor_whatsapp', 'click_vendor_instagram', 'click_vendor_site', 'click_fg_logo'];
  // Cap fallback paging at 10 batches per table to protect Cloudflare Workers subrequest limits on viral H-days.
  const [activeSetResolved, viewRows, rsvpRows, vendorRows] = await Promise.all([
    activeSetArg
      ? Promise.resolve(activeSetArg)
      : adminSupabase
          .from('weddings')
          .select('id')
          .is('deleted_at', null)
          .then(({ data }) => new Set((data || []).map((w: any) => String(w.id)))),
    fetchAllRows<any>(
      (from, to) =>
        adminSupabase
          .from('invitation_views')
          .select('wedding_id, created_at')
          .gte('created_at', period.sinceIso!)
          .lt('created_at', period.untilIso!)
          .range(from, to) as any,
      1000,
      10
    ),
    fetchAllRows<any>(
      (from, to) =>
        adminSupabase
          .from('rsvps')
          .select('wedding_id, created_at')
          .gte('created_at', period.sinceIso!)
          .lt('created_at', period.untilIso!)
          .range(from, to) as any,
      1000,
      10
    ),
    fetchAllRows<any>(
      (from, to) =>
        adminSupabase
          .from('invitation_events')
          .select('wedding_id, created_at')
          .in('event_type', vendorEvents)
          .gte('created_at', period.sinceIso!)
          .lt('created_at', period.untilIso!)
          .range(from, to) as any,
      1000,
      10
    )
  ]);

  const activeSet = activeSetResolved;

  const todayWita = toMakassarDateKey(new Date(nowMs));
  const maxHour =
    period.endDate === todayWita
      ? Math.min(23, new Date(nowMs + 8 * 3_600_000).getUTCHours())
      : 23;

  const buckets = Array.from({ length: maxHour + 1 }, (_, h) => {
    const hh = String(h).padStart(2, '0');
    return {
      date: `${period.startDate}T${hh}`,
      label: `${hh}:00`,
      views: 0,
      rsvps: 0,
      vendorLeads: 0
    };
  });

  const getWitaHour = (iso: string) => {
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return -1;
    return new Date(ms + 8 * 3_600_000).getUTCHours();
  };

  for (const row of viewRows) {
    if (!activeSet.has(row.wedding_id)) continue;
    const h = getWitaHour(row.created_at);
    if (h >= 0 && h <= maxHour) buckets[h].views += 1;
  }
  for (const row of rsvpRows) {
    if (!activeSet.has(row.wedding_id)) continue;
    const h = getWitaHour(row.created_at);
    if (h >= 0 && h <= maxHour) buckets[h].rsvps += 1;
  }
  for (const row of vendorRows) {
    if (!activeSet.has(row.wedding_id)) continue;
    const h = getWitaHour(row.created_at);
    if (h >= 0 && h <= maxHour) buckets[h].vendorLeads += 1;
  }

  return buckets;
}

/**
 * Fetches compact platform-wide visitor funnel, vendor lead, device/browser, daily WITA trend,
 * template performance, RSVP sentiment, and top-slug leaderboards filtered uniformly across all 3 categories.
 */
export async function getPlatformAnalyticsOverview(
  periodInput?:
    | number
    | string
    | null
    | { days?: number | string | null; preset?: string | null; start?: string | null; end?: string | null }
): Promise<PlatformAnalyticsOverview> {
  const normalizedInput =
    periodInput && typeof periodInput === 'object'
      ? periodInput
      : { days: periodInput };
  const period = resolveOverviewPeriodFilter(normalizedInput);
  const adminSupabase = await getSupabaseAdmin();

  const { data: rangeData, error: rangeErr } = await adminSupabase.rpc('get_platform_analytics_overview_range', {
    p_start_date: period.startDate,
    p_end_date: period.endDate
  });

  if (!rangeErr && rangeData && typeof rangeData === 'object') {
    const rawRange = rangeData as any;
    const enrichedRange =
      period.seriesGranularity === 'hour' && rawRange.seriesGranularity !== 'hour'
        ? {
            ...rawRange,
            seriesGranularity: 'hour',
            dailySeries: await buildHourlySeriesFallback(adminSupabase, period)
          }
        : rawRange;
    const enrichedPeriod = {
      ...period,
      chartTruncated: Boolean(enrichedRange.chartTruncated)
    };
    return buildOverviewFromRpcPayload(enrichedRange, enrichedPeriod, {
      schemaMissingOverviewRpc: false,
      schemaMissingRangeRpc: false
    });
  }

  if (rangeErr && !isMissingRpcError(rangeErr, ['get_platform_analytics_overview_range'])) {
    throw rangeErr;
  }

  const { activeSet, ...categoryData } = await buildPeriodCategoryBreakdownFallback(adminSupabase, period);
  const hourlyFallbackSeries =
    period.days === 1 ? await buildHourlySeriesFallback(adminSupabase, period, activeSet) : null;

  if (!period.isCustom) {
    const { data: legacyData, error: legacyErr } = await adminSupabase.rpc('get_platform_analytics_overview', {
      p_days: period.days
    });

    if (!legacyErr && legacyData && typeof legacyData === 'object') {
      const normalizedLegacy =
        hourlyFallbackSeries !== null
          ? {
              ...(legacyData as any),
              seriesGranularity: 'hour',
              dailySeries: hourlyFallbackSeries
            }
          : legacyData;
      return buildOverviewFromRpcPayload(
        normalizedLegacy,
        { ...period, chartTruncated: period.days === 0 },
        { schemaMissingOverviewRpc: false, schemaMissingRangeRpc: true },
        categoryData
      );
    }

    if (legacyErr && !isMissingRpcError(legacyErr, ['get_platform_analytics_overview'])) {
      throw legacyErr;
    }
  }

  const countHead = async (table: 'invitation_views' | 'rsvps' | 'invitation_events', eventType?: string) => {
    let q = adminSupabase.from(table).select('id', { count: 'exact', head: true });
    if (eventType) q = q.eq('event_type', eventType);
    if (period.sinceIso) q = q.gte('created_at', period.sinceIso);
    if (period.untilIso) q = q.lt('created_at', period.untilIso);
    const { count } = await q;
    return Number(count || 0);
  };

  const eventKeys = [
    'open_cover',
    'click_maps',
    'copy_gift',
    'view_gallery',
    'play_music',
    'play_video',
    'click_rsvp',
    'click_wishes',
    'click_vendor_whatsapp',
    'click_vendor_instagram',
    'click_vendor_site',
    'click_fg_logo'
  ] as const;

  const [totalViews, totalRsvps, totalEvents, ...evCounts] = await Promise.all([
    countHead('invitation_views'),
    countHead('rsvps'),
    countHead('invitation_events'),
    ...eventKeys.map((ev) => countHead('invitation_events', ev))
  ]);

  const eventsMap: Record<string, number> = {};
  eventKeys.forEach((ev, idx) => {
    eventsMap[ev] = evCounts[idx] || 0;
  });

  return buildOverviewFromRpcPayload(
    {
      totalViews,
      totalRsvps,
      totalEvents,
      events: eventsMap,
      devices: {},
      browsers: [],
      topVendorSlugs: [],
      seriesGranularity: hourlyFallbackSeries !== null ? 'hour' : 'day',
      dailySeries: hourlyFallbackSeries ?? []
    },
    { ...period, chartTruncated: false },
    { schemaMissingOverviewRpc: true, schemaMissingRangeRpc: true },
    categoryData
  );
}
