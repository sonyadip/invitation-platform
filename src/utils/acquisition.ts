import type { AcquisitionChannel, AdPlatform, AdSpend, FgPartner } from '../types';

export const ACQUISITION_CHANNEL_OPTIONS: ReadonlyArray<{
  value: AcquisitionChannel;
  label: string;
  shortLabel: string;
}> = [
  { value: 'ads', label: 'Paid Ads (Iklan Berbayar)', shortLabel: 'Ads' },
  { value: 'fg', label: 'FG / Partner Fotografer', shortLabel: 'FG' },
  { value: 'organic', label: 'Organic Sosial Media / Search', shortLabel: 'Organic' },
  { value: 'referral', label: 'Referral Klien / Kerabat', shortLabel: 'Referral' },
  { value: 'repeat', label: 'Repeat Order', shortLabel: 'Repeat' },
  { value: 'direct', label: 'Direct / Website', shortLabel: 'Direct' }
];

export const AD_PLATFORM_OPTIONS: ReadonlyArray<{
  value: AdPlatform;
  label: string;
  shortLabel: string;
}> = [
  { value: 'meta_ig', label: 'Meta Ads (Instagram)', shortLabel: 'Meta IG' },
  { value: 'tiktok', label: 'TikTok Ads', shortLabel: 'TikTok' },
  { value: 'meta_fb', label: 'Meta Ads (Facebook)', shortLabel: 'Meta FB' },
  { value: 'google', label: 'Google Ads', shortLabel: 'Google' },
  { value: 'other', label: 'Ads Lainnya', shortLabel: 'Ads Lainnya' }
];

export const ORGANIC_PLATFORM_OPTIONS: ReadonlyArray<{
  value: string;
  label: string;
  shortLabel: string;
}> = [
  { value: 'ig_organic', label: 'Instagram Organic', shortLabel: 'IG Organic' },
  { value: 'tiktok_organic', label: 'TikTok Organic', shortLabel: 'TikTok Organic' },
  { value: 'google_organic', label: 'Google Search / Maps', shortLabel: 'SEO / Maps' },
  { value: 'other_organic', label: 'Organic Lainnya', shortLabel: 'Organic' }
];

export const LANDING_TARGET_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'special-deal', label: '/special-deal (Promo)' },
  { value: 'flash-sale', label: '/flash-sale (Promo 99rb)' },
  { value: 'home', label: 'Homepage (senadda.id)' },
  { value: 'wa_direct', label: 'Click-to-WhatsApp Langsung' },
  { value: 'template_preview', label: 'Preview Template' },
  { value: 'other', label: 'Lainnya' }
];

const CHANNEL_SET = new Set<string>(ACQUISITION_CHANNEL_OPTIONS.map((o) => o.value));
const AD_PLATFORM_SET = new Set<string>(AD_PLATFORM_OPTIONS.map((o) => o.value));
const ORGANIC_PLATFORM_SET = new Set<string>(ORGANIC_PLATFORM_OPTIONS.map((o) => o.value));

export function normalizeFgNameKey(name: string | null | undefined): string {
  return String(name || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function formatFgHandleFromUrl(rawUrl?: string | null): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';

  if (trimmed.startsWith('@')) {
    const handle = trimmed.slice(1).split(/[/?#]/)[0]?.trim();
    return handle ? `@${handle}` : '';
  }

  try {
    const parsed = new URL(trimmed.includes('://') ? trimmed : `https://${trimmed}`);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'instagram.com' || host === 'instagr.am') {
      const seg = parsed.pathname.split('/').map((s) => s.trim()).filter(Boolean)[0];
      if (seg && !['p', 'reel', 'reels', 'stories', 'explore'].includes(seg.toLowerCase())) {
        return `@${seg.replace(/^@/, '')}`;
      }
    }
    return host;
  } catch {
    return trimmed;
  }
}

export function getAdPlatformLabel(platform?: string | null, short = false): string {
  const found = AD_PLATFORM_OPTIONS.find((item) => item.value === platform);
  if (found) return short ? found.shortLabel : found.label;
  const organic = ORGANIC_PLATFORM_OPTIONS.find((item) => item.value === platform);
  if (organic) return short ? organic.shortLabel : organic.label;
  return platform ? String(platform) : 'Lainnya';
}

export function getChannelLabel(channel?: string | null): string {
  const found = ACQUISITION_CHANNEL_OPTIONS.find((item) => item.value === channel);
  return found ? found.label : 'Belum Diisi';
}

export interface NormalizedAcquisitionPayload {
  acquisitionChannel: AcquisitionChannel | null;
  acquisitionPlatform: string | null;
  fgPartnerId: string | null;
  fgCommission: number;
  acquisitionCampaign: string | null;
}

export function normalizeAcquisitionData(raw: {
  channel?: string | null;
  platform?: string | null;
  fgPartnerId?: string | null;
  fgCommission?: string | number | null;
  campaign?: string | null;
}): NormalizedAcquisitionPayload {
  const rawChannel = String(raw.channel || '').trim().toLowerCase();
  if (!rawChannel || !CHANNEL_SET.has(rawChannel)) {
    return {
      acquisitionChannel: null,
      acquisitionPlatform: null,
      fgPartnerId: null,
      fgCommission: 0,
      acquisitionCampaign: null
    };
  }

  const channel = rawChannel as AcquisitionChannel;
  const campaign = String(raw.campaign || '').trim().slice(0, 120) || null;
  const rawPlatform = String(raw.platform || '').trim().toLowerCase();

  if (channel === 'ads') {
    const platform = AD_PLATFORM_SET.has(rawPlatform) ? rawPlatform : 'meta_ig';
    return {
      acquisitionChannel: 'ads',
      acquisitionPlatform: platform,
      fgPartnerId: null,
      fgCommission: 0,
      acquisitionCampaign: campaign
    };
  }

  if (channel === 'fg') {
    const parsedComm = Number(raw.fgCommission ?? 0);
    const fgCommission = Number.isFinite(parsedComm) && parsedComm > 0 ? Math.round(parsedComm) : 0;
    const fgPartnerId = String(raw.fgPartnerId || '').trim() || null;
    return {
      acquisitionChannel: 'fg',
      acquisitionPlatform: null,
      fgPartnerId,
      fgCommission,
      acquisitionCampaign: campaign
    };
  }

  if (channel === 'organic') {
    const platform = ORGANIC_PLATFORM_SET.has(rawPlatform) ? rawPlatform : 'ig_organic';
    return {
      acquisitionChannel: 'organic',
      acquisitionPlatform: platform,
      fgPartnerId: null,
      fgCommission: 0,
      acquisitionCampaign: campaign
    };
  }

  return {
    acquisitionChannel: channel,
    acquisitionPlatform: null,
    fgPartnerId: null,
    fgCommission: 0,
    acquisitionCampaign: campaign
  };
}

export interface AcquisitionBadgeInfo {
  label: string;
  sublabel: string | null;
  tone: 'ads' | 'fg' | 'organic' | 'referral' | 'unassigned';
}

export function formatAcquisitionBadge(
  input: {
    acquisitionChannel?: string | null;
    acquisitionPlatform?: string | null;
    fgPartnerId?: string | null;
    fgPartnerName?: string | null;
    acquisitionCampaign?: string | null;
  }
): AcquisitionBadgeInfo {
  const ch = input.acquisitionChannel;
  if (!ch) {
    return { label: 'Belum Diisi', sublabel: null, tone: 'unassigned' };
  }
  if (ch === 'ads') {
    return {
      label: getAdPlatformLabel(input.acquisitionPlatform, true),
      sublabel: input.acquisitionCampaign || null,
      tone: 'ads'
    };
  }
  if (ch === 'fg') {
    return {
      label: input.fgPartnerName ? `FG: ${input.fgPartnerName}` : 'FG Partner',
      sublabel: input.acquisitionCampaign || null,
      tone: 'fg'
    };
  }
  if (ch === 'organic') {
    return {
      label: getAdPlatformLabel(input.acquisitionPlatform, true),
      sublabel: input.acquisitionCampaign || null,
      tone: 'organic'
    };
  }
  const chObj = ACQUISITION_CHANNEL_OPTIONS.find((o) => o.value === ch);
  return {
    label: chObj ? chObj.shortLabel : String(ch),
    sublabel: input.acquisitionCampaign || null,
    tone: 'referral'
  };
}

/** Converts an ISO timestamp or YYYY-MM-DD into Asia/Makassar (WITA) YYYY-MM-DD date string. */
export function toMakassarDateKey(value: string | Date | null | undefined): string {
  if (!value) return '';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return value.trim();
  }
  const date = value instanceof Date ? value : new Date(value);
  if (isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-CA', { timeZone: 'Asia/Makassar' });
}

function parseUtcDayMs(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return NaN;
  return Date.UTC(y, m - 1, d);
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Computes overlap fraction (0..1) between a spend entry [spend_date, period_end || spend_date]
 * and an optional inclusive [startDate, endDate] filter window.
 */
export function computeSpendOverlapFactor(
  spendDate: string,
  periodEnd: string | null | undefined,
  startDate?: string | null,
  endDate?: string | null
): number {
  const sStr = toMakassarDateKey(spendDate);
  const eStr = toMakassarDateKey(periodEnd || spendDate) || sStr;
  if (!sStr) return 0;

  const sMs = parseUtcDayMs(sStr);
  const eMs = Math.max(sMs, parseUtcDayMs(eStr));
  if (isNaN(sMs) || isNaN(eMs)) return 0;

  if (!startDate && !endDate) return 1;

  const filterStart = startDate ? parseUtcDayMs(startDate) : -Infinity;
  const filterEnd = endDate ? parseUtcDayMs(endDate) : Infinity;

  const overlapStart = Math.max(sMs, filterStart);
  const overlapEnd = Math.min(eMs, filterEnd);
  if (overlapEnd < overlapStart) return 0;

  const totalDays = Math.floor((eMs - sMs) / MS_PER_DAY) + 1;
  const overlapDays = Math.floor((overlapEnd - overlapStart) / MS_PER_DAY) + 1;
  return Math.min(1, overlapDays / totalDays);
}

export interface AcquisitionWeddingItem {
  id: string;
  slug: string;
  coupleName: string;
  status: string;
  template: string;
  purchasePrice: number | null;
  acquisitionChannel: string | null;
  acquisitionPlatform: string | null;
  fgPartnerId: string | null;
  fgCommission: number;
  acquisitionCampaign: string | null;
  createdAt: string;
  viewCount: number;
  fgLogoClicks: number;
}

export interface PlatformBreakdownRow {
  platform: AdPlatform;
  label: string;
  spend: number;
  tax: number;
  totalSpend: number;
  leads: number;
  orders: number;
  paidOrders: number;
  revenue: number;
  roas: number | null;
  cac: number | null;
  cpl: number | null;
  closingRate: number | null;
}

export interface ChannelBreakdownRow {
  key: string;
  label: string;
  orders: number;
  paidOrders: number;
  revenue: number;
  spend: number;
  commission: number;
  netContribution: number;
  sharePercent: number;
}

export interface FgLeaderboardRow {
  partner: FgPartner;
  orders: number;
  paidOrders: number;
  revenue: number;
  commission: number;
  netRevenue: number;
  totalViews: number;
  fgLogoClicks: number;
}

export interface AcquisitionMetricsReport {
  totals: {
    orders: number;
    paidOrders: number;
    grossRevenue: number;
    adSpendBase: number;
    adSpendTax: number;
    totalAdSpend: number;
    totalFgCommission: number;
    netProfit: number;
    paidAdsRevenue: number;
    paidAdsOrders: number;
    paidAdsPaidOrders: number;
    paidRoas: number | null;
    blendedRoas: number | null;
    avgCac: number | null;
    totalLeads: number;
    avgCpl: number | null;
    adClosingRate: number | null;
    unassignedCount: number;
  };
  platformRows: PlatformBreakdownRow[];
  channelRows: ChannelBreakdownRow[];
  fgLeaderboard: FgLeaderboardRow[];
  unassignedWeddings: AcquisitionWeddingItem[];
}

export function computeAcquisitionMetrics(params: {
  weddings: AcquisitionWeddingItem[];
  adSpends: AdSpend[];
  fgPartners: FgPartner[];
  startDate?: string | null;
  endDate?: string | null;
  includeDraft?: boolean;
}): AcquisitionMetricsReport {
  const { weddings, adSpends, fgPartners, startDate, endDate, includeDraft = true } = params;

  const filteredWeddings = weddings.filter((w) => {
    if (!includeDraft && w.status !== 'published') return false;
    const dayKey = toMakassarDateKey(w.createdAt);
    if (!dayKey) return false;
    if (startDate && dayKey < startDate) return false;
    if (endDate && dayKey > endDate) return false;
    return true;
  });

  const platformBuckets = new Map<
    AdPlatform,
    { spend: number; tax: number; leadsFloat: number; orders: number; paidOrders: number; revenue: number }
  >();
  for (const opt of AD_PLATFORM_OPTIONS) {
    platformBuckets.set(opt.value, { spend: 0, tax: 0, leadsFloat: 0, orders: 0, paidOrders: 0, revenue: 0 });
  }

  let adSpendBase = 0;
  let adSpendTax = 0;
  let totalLeadsFloat = 0;

  for (const spend of adSpends) {
    const factor = computeSpendOverlapFactor(spend.spend_date, spend.period_end, startDate, endDate);
    if (factor <= 0) continue;

    const platform: AdPlatform = AD_PLATFORM_SET.has(spend.platform)
      ? (spend.platform as AdPlatform)
      : 'other';
    const bucket = platformBuckets.get(platform)!;

    const amt = Math.round(Number(spend.amount || 0) * factor);
    const tax = Math.round(Number(spend.tax_amount || 0) * factor);
    const leads = spend.leads_count ? Number(spend.leads_count) * factor : 0;

    bucket.spend += amt;
    bucket.tax += tax;
    bucket.leadsFloat += leads;

    adSpendBase += amt;
    adSpendTax += tax;
    totalLeadsFloat += leads;
  }

  const totalLeads = Math.round(totalLeadsFloat);
  const totalAdSpend = adSpendBase + adSpendTax;

  const channelBuckets = new Map<
    string,
    { label: string; orders: number; paidOrders: number; revenue: number; commission: number }
  >();
  for (const opt of ACQUISITION_CHANNEL_OPTIONS) {
    channelBuckets.set(opt.value, {
      label: opt.label,
      orders: 0,
      paidOrders: 0,
      revenue: 0,
      commission: 0
    });
  }
  channelBuckets.set('unassigned', {
    label: 'Belum Diisi (Unassigned)',
    orders: 0,
    paidOrders: 0,
    revenue: 0,
    commission: 0
  });

  const fgStatsMap = new Map<
    string,
    { orders: number; paidOrders: number; revenue: number; commission: number; totalViews: number; fgLogoClicks: number }
  >();
  for (const partner of fgPartners) {
    fgStatsMap.set(partner.id, {
      orders: 0,
      paidOrders: 0,
      revenue: 0,
      commission: 0,
      totalViews: 0,
      fgLogoClicks: 0
    });
  }

  let grossRevenue = 0;
  let paidOrders = 0;
  let totalFgCommission = 0;
  let paidAdsRevenue = 0;
  let paidAdsOrders = 0;
  let paidAdsPaidOrders = 0;
  const unassignedWeddings: AcquisitionWeddingItem[] = [];

  for (const w of filteredWeddings) {
    const price = w.purchasePrice && w.purchasePrice > 0 ? Number(w.purchasePrice) : 0;
    const comm = w.fgCommission && w.fgCommission > 0 ? Number(w.fgCommission) : 0;

    grossRevenue += price;
    if (price > 0) paidOrders += 1;

    const chKey = w.acquisitionChannel && channelBuckets.has(w.acquisitionChannel)
      ? w.acquisitionChannel
      : 'unassigned';
    const chBucket = channelBuckets.get(chKey)!;
    chBucket.orders += 1;
    if (price > 0) chBucket.paidOrders += 1;
    chBucket.revenue += price;
    chBucket.commission += comm;

    if (chKey === 'unassigned') {
      unassignedWeddings.push(w);
    }

    if (w.acquisitionChannel === 'ads') {
      paidAdsOrders += 1;
      if (price > 0) paidAdsPaidOrders += 1;
      paidAdsRevenue += price;
      const plat: AdPlatform = AD_PLATFORM_SET.has(w.acquisitionPlatform || '')
        ? (w.acquisitionPlatform as AdPlatform)
        : 'other';
      const pBucket = platformBuckets.get(plat)!;
      pBucket.orders += 1;
      if (price > 0) pBucket.paidOrders += 1;
      pBucket.revenue += price;
    }

    if (w.acquisitionChannel === 'fg') {
      totalFgCommission += comm;
      if (w.fgPartnerId && fgStatsMap.has(w.fgPartnerId)) {
        const fgBucket = fgStatsMap.get(w.fgPartnerId)!;
        fgBucket.orders += 1;
        if (price > 0) fgBucket.paidOrders += 1;
        fgBucket.revenue += price;
        fgBucket.commission += comm;
        fgBucket.totalViews += w.viewCount || 0;
        fgBucket.fgLogoClicks += w.fgLogoClicks || 0;
      }
    }
  }

  const platformRows: PlatformBreakdownRow[] = AD_PLATFORM_OPTIONS.map((opt) => {
    const b = platformBuckets.get(opt.value)!;
    const totSpend = b.spend + b.tax;
    const leads = Math.round(b.leadsFloat);
    return {
      platform: opt.value,
      label: opt.label,
      spend: b.spend,
      tax: b.tax,
      totalSpend: totSpend,
      leads,
      orders: b.orders,
      paidOrders: b.paidOrders,
      revenue: b.revenue,
      roas: totSpend > 0 ? b.revenue / totSpend : null,
      cac: b.paidOrders > 0 && totSpend > 0 ? totSpend / b.paidOrders : null,
      cpl: leads > 0 && totSpend > 0 ? totSpend / leads : null,
      closingRate: leads > 0 ? (b.paidOrders / leads) * 100 : null
    };
  });

  const totalOrdersCount = filteredWeddings.length;
  const channelRows: ChannelBreakdownRow[] = Array.from(channelBuckets.entries())
    .map(([key, b]) => {
      const spend = key === 'ads' ? totalAdSpend : 0;
      return {
        key,
        label: b.label,
        orders: b.orders,
        paidOrders: b.paidOrders,
        revenue: b.revenue,
        spend,
        commission: b.commission,
        netContribution: b.revenue - spend - b.commission,
        sharePercent: totalOrdersCount > 0 ? Math.round((b.orders / totalOrdersCount) * 100) : 0
      };
    })
    .filter((row) => row.orders > 0 || row.spend > 0);

  const fgLeaderboard: FgLeaderboardRow[] = fgPartners
    .map((partner) => {
      const stats = fgStatsMap.get(partner.id)!;
      return {
        partner,
        orders: stats.orders,
        paidOrders: stats.paidOrders,
        revenue: stats.revenue,
        commission: stats.commission,
        netRevenue: stats.revenue - stats.commission,
        totalViews: stats.totalViews,
        fgLogoClicks: stats.fgLogoClicks
      };
    })
    .sort((a, b) => b.revenue - a.revenue || b.orders - a.orders || a.partner.name.localeCompare(b.partner.name));

  return {
    totals: {
      orders: totalOrdersCount,
      paidOrders,
      grossRevenue,
      adSpendBase,
      adSpendTax,
      totalAdSpend,
      totalFgCommission,
      netProfit: grossRevenue - totalAdSpend - totalFgCommission,
      paidAdsRevenue,
      paidAdsOrders,
      paidAdsPaidOrders,
      paidRoas: totalAdSpend > 0 ? paidAdsRevenue / totalAdSpend : null,
      blendedRoas: totalAdSpend > 0 ? grossRevenue / totalAdSpend : null,
      avgCac: paidAdsPaidOrders > 0 && totalAdSpend > 0 ? totalAdSpend / paidAdsPaidOrders : null,
      totalLeads,
      avgCpl: totalLeads > 0 && totalAdSpend > 0 ? totalAdSpend / totalLeads : null,
      adClosingRate: totalLeads > 0 ? (paidAdsPaidOrders / totalLeads) * 100 : null,
      unassignedCount: unassignedWeddings.length
    },
    platformRows,
    channelRows,
    fgLeaderboard,
    unassignedWeddings
  };
}
