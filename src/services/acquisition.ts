import { fetchAllRows } from '../lib/supabase';
import { getSupabaseAdmin } from '../lib/supabase-admin';
import type { AdPlatform, AdSpend, FgPartner } from '../types';
import {
  AD_PLATFORM_OPTIONS,
  computeAcquisitionMetrics,
  normalizeAcquisitionData,
  normalizeFgNameKey,
  type AcquisitionMetricsReport,
  type AcquisitionWeddingItem
} from '../utils/acquisition';
import { formatSafeExternalUrl } from '../utils/security';
import { isMissingColumnError, isMissingRelationError } from '../utils/template-helpers';
import { logActivity } from './activity-log';
import { buildTemplateHalfPriceMap, getPlatformSettings } from './platform-settings';
import { findSupabaseStorageUrl, isSupabaseFallbackAllowed, type RuntimeEnv } from './r2-storage';

function normalizeInstagramInput(raw?: string | null): string | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  if (/^(https?:\/\/|@)/i.test(trimmed) || trimmed.includes('.') || trimmed.includes('/')) {
    return formatSafeExternalUrl(trimmed);
  }
  return formatSafeExternalUrl(`@${trimmed}`);
}

const ACQUISITION_WEDDING_COLS = [
  'acquisition_channel',
  'acquisition_platform',
  'fg_partner_id',
  'fg_commission',
  'acquisition_campaign'
];

const AD_PLATFORM_SET = new Set<string>(AD_PLATFORM_OPTIONS.map((o) => o.value));

export function isSchemaMissingAcquisitionError(error: any): boolean {
  return (
    isMissingRelationError(error, ['fg_partners', 'ad_spends']) ||
    isMissingColumnError(error, ACQUISITION_WEDDING_COLS)
  );
}

function getAcquisitionMigrationError(context: string): Error {
  return new Error(
    `${context}: Jalankan db/migrations/20261206_acquisition_tracking_and_ad_spends.sql di Supabase SQL Editor terlebih dahulu.`
  );
}

function assertNoSupabaseMediaUrl(url: string | null | undefined, runtimeEnv?: RuntimeEnv): void {
  if (!url || isSupabaseFallbackAllowed(runtimeEnv)) return;
  const hit = findSupabaseStorageUrl(url);
  if (hit) {
    throw new Error(`Logo FG wajib diupload ke Cloudflare R2 (media.senadda.id), bukan Supabase Storage (${hit}).`);
  }
}

export async function listFgPartners(options: { activeOnly?: boolean; runtimeEnv?: RuntimeEnv } = {}): Promise<{
  partners: FgPartner[];
  schemaMissing: boolean;
}> {
  try {
    const adminSupabase = await getSupabaseAdmin(options.runtimeEnv);
    let query = adminSupabase
      .from('fg_partners')
      .select('*')
      .order('is_active', { ascending: false })
      .order('name', { ascending: true });

    if (options.activeOnly) {
      query = query.eq('is_active', true);
    }

    const { data, error } = await query;
    if (error) {
      if (isMissingRelationError(error, ['fg_partners'])) {
        return { partners: [], schemaMissing: true };
      }
      throw error;
    }

    return {
      partners: (data || []) as FgPartner[],
      schemaMissing: false
    };
  } catch (error) {
    if (isMissingRelationError(error, ['fg_partners'])) {
      return { partners: [], schemaMissing: true };
    }
    throw error;
  }
}

export async function getFgPartnerById(id: string | null | undefined, runtimeEnv?: RuntimeEnv): Promise<FgPartner | null> {
  if (!id) return null;
  try {
    const adminSupabase = await getSupabaseAdmin(runtimeEnv);
    const { data, error } = await adminSupabase
      .from('fg_partners')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (error) {
      if (isMissingRelationError(error, ['fg_partners'])) return null;
      throw error;
    }
    return (data as FgPartner) || null;
  } catch (error) {
    if (isMissingRelationError(error, ['fg_partners'])) return null;
    throw error;
  }
}

export async function findOrCreateFgPartner(input: {
  name: string;
  instagramUrl?: string | null;
  whatsapp?: string | null;
  logoUrl?: string | null;
  logoColorMode?: 'original' | 'white';
  defaultLabel?: string | null;
  runtimeEnv?: RuntimeEnv;
}): Promise<FgPartner> {
  const cleanName = String(input.name || '').trim().replace(/\s+/g, ' ');
  const nameKey = normalizeFgNameKey(cleanName);
  if (!nameKey) {
    throw new Error('Nama FG partner tidak boleh kosong.');
  }

  const resolvedLogoUrl = formatSafeExternalUrl(input.logoUrl || null);
  assertNoSupabaseMediaUrl(resolvedLogoUrl, input.runtimeEnv);

  const adminSupabase = await getSupabaseAdmin(input.runtimeEnv);
  const { data: existing, error: lookupError } = await adminSupabase
    .from('fg_partners')
    .select('*')
    .eq('name_key', nameKey)
    .maybeSingle();

  if (lookupError) {
    if (isMissingRelationError(lookupError, ['fg_partners'])) {
      throw getAcquisitionMigrationError('Tabel fg_partners belum tersedia');
    }
    throw lookupError;
  }

  if (existing) {
    return existing as FgPartner;
  }

  const { data: created, error: insertError } = await adminSupabase
    .from('fg_partners')
    .insert({
      name: cleanName.slice(0, 255),
      name_key: nameKey.slice(0, 255),
      instagram_url: normalizeInstagramInput(input.instagramUrl),
      whatsapp: String(input.whatsapp || '').trim().slice(0, 50) || null,
      logo_url: resolvedLogoUrl,
      logo_color_mode: input.logoColorMode === 'white' ? 'white' : 'original',
      default_label: String(input.defaultLabel || '').trim().slice(0, 100) || null,
      is_active: true
    })
    .select('*')
    .single();

  if (insertError) {
    if (isMissingRelationError(insertError, ['fg_partners'])) {
      throw getAcquisitionMigrationError('Tabel fg_partners belum tersedia');
    }
    throw insertError;
  }

  await logActivity({
    actor_type: 'admin',
    action: 'fg_partner.create',
    entity_type: 'fg_partner',
    entity_id: created.id,
    description: `Menambahkan partner FG '${created.name}'.`
  });

  return created as FgPartner;
}

export interface SaveFgPartnerInput {
  id?: string | null;
  name: string;
  instagramUrl?: string | null;
  whatsapp?: string | null;
  logoUrl?: string | null;
  logoColorMode?: 'original' | 'white';
  defaultLabel?: string | null;
  notes?: string | null;
  isActive?: boolean;
  runtimeEnv?: RuntimeEnv;
}

export async function saveFgPartner(input: SaveFgPartnerInput): Promise<FgPartner> {
  const cleanName = String(input.name || '').trim().replace(/\s+/g, ' ');
  const nameKey = normalizeFgNameKey(cleanName);
  if (!nameKey) {
    throw new Error('Nama FG / Studio wajib diisi.');
  }

  const adminSupabase = await getSupabaseAdmin(input.runtimeEnv);

  const { data: conflict, error: conflictError } = await adminSupabase
    .from('fg_partners')
    .select('id')
    .eq('name_key', nameKey)
    .maybeSingle();

  if (conflictError) {
    if (isMissingRelationError(conflictError, ['fg_partners'])) {
      throw getAcquisitionMigrationError('Tabel fg_partners belum tersedia');
    }
    throw conflictError;
  }

  if (conflict && conflict.id !== input.id) {
    throw new Error(`Partner FG dengan nama "${cleanName}" sudah terdaftar.`);
  }

  const resolvedLogoUrl = formatSafeExternalUrl(input.logoUrl || null);
  assertNoSupabaseMediaUrl(resolvedLogoUrl, input.runtimeEnv);

  const payload = {
    name: cleanName.slice(0, 255),
    name_key: nameKey.slice(0, 255),
    instagram_url: normalizeInstagramInput(input.instagramUrl),
    whatsapp: String(input.whatsapp || '').trim().slice(0, 50) || null,
    logo_url: resolvedLogoUrl,
    logo_color_mode: input.logoColorMode === 'white' ? 'white' : 'original',
    default_label: String(input.defaultLabel || '').trim().slice(0, 100) || null,
    notes: String(input.notes || '').trim() || null,
    is_active: input.isActive !== false
  };

  if (input.id) {
    const { data, error } = await adminSupabase
      .from('fg_partners')
      .update(payload)
      .eq('id', input.id)
      .select('*')
      .single();
    if (error) throw error;

    await logActivity({
      actor_type: 'admin',
      action: 'fg_partner.update',
      entity_type: 'fg_partner',
      entity_id: data.id,
      description: `Memperbarui data partner FG '${data.name}'.`
    });
    return data as FgPartner;
  }

  const { data, error } = await adminSupabase
    .from('fg_partners')
    .insert(payload)
    .select('*')
    .single();
  if (error) throw error;

  await logActivity({
    actor_type: 'admin',
    action: 'fg_partner.create',
    entity_type: 'fg_partner',
    entity_id: data.id,
    description: `Menambahkan partner FG '${data.name}'.`
  });

  return data as FgPartner;
}

export async function deleteFgPartner(id: string, runtimeEnv?: RuntimeEnv): Promise<void> {
  if (!id) throw new Error('FG Partner ID is required.');
  const adminSupabase = await getSupabaseAdmin(runtimeEnv);

  const { data: existing } = await adminSupabase
    .from('fg_partners')
    .select('id, name')
    .eq('id', id)
    .maybeSingle();

  const { error } = await adminSupabase.from('fg_partners').delete().eq('id', id);
  if (error) {
    if (isMissingRelationError(error, ['fg_partners'])) {
      throw getAcquisitionMigrationError('Tabel fg_partners belum tersedia');
    }
    throw error;
  }

  await logActivity({
    actor_type: 'admin',
    action: 'fg_partner.delete',
    entity_type: 'fg_partner',
    entity_id: id,
    description: `Menghapus partner FG '${existing?.name || id}'.`
  });
}

export interface SaveAdSpendInput {
  id?: string | null;
  platform: string;
  spendDate: string;
  periodEnd?: string | null;
  campaignName?: string | null;
  landingTarget?: string | null;
  amount: number | string;
  taxAmount?: number | string | null;
  leadsCount?: number | string | null;
  notes?: string | null;
  createdBy?: string;
  runtimeEnv?: RuntimeEnv;
}

export async function saveAdSpend(input: SaveAdSpendInput): Promise<AdSpend> {
  const platform = String(input.platform || '').trim().toLowerCase() as AdPlatform;
  if (!AD_PLATFORM_SET.has(platform)) {
    throw new Error('Platform iklan tidak valid.');
  }

  const spendDate = String(input.spendDate || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(spendDate)) {
    throw new Error('Tanggal mulai pengeluaran iklan wajib diisi (YYYY-MM-DD).');
  }

  const periodEndRaw = String(input.periodEnd || '').trim();
  let periodEnd: string | null = null;
  if (periodEndRaw) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(periodEndRaw)) {
      throw new Error('Format tanggal akhir tidak valid.');
    }
    if (periodEndRaw < spendDate) {
      throw new Error('Tanggal akhir tidak boleh lebih awal dari tanggal mulai.');
    }
    periodEnd = periodEndRaw === spendDate ? null : periodEndRaw;
  }

  if (input.amount === '' || input.amount === null || input.amount === undefined) {
    throw new Error('Nominal biaya iklan wajib diisi.');
  }
  const amount = Math.round(Number(input.amount));
  if (!Number.isFinite(amount) || amount < 0) {
    throw new Error('Nominal biaya iklan harus berupa angka >= 0.');
  }

  const taxRaw = input.taxAmount === '' || input.taxAmount === null || input.taxAmount === undefined ? 0 : Number(input.taxAmount);
  const taxAmount = Math.round(taxRaw);
  if (!Number.isFinite(taxAmount) || taxAmount < 0) {
    throw new Error('Nominal pajak/PPN harus berupa angka >= 0.');
  }

  let leadsCount: number | null = null;
  if (input.leadsCount !== '' && input.leadsCount !== null && input.leadsCount !== undefined) {
    const parsedLeads = Math.round(Number(input.leadsCount));
    if (!Number.isFinite(parsedLeads) || parsedLeads < 0) {
      throw new Error('Jumlah leads harus berupa angka >= 0.');
    }
    leadsCount = parsedLeads;
  }

  const adminSupabase = await getSupabaseAdmin(input.runtimeEnv);
  const basePayload = {
    platform,
    spend_date: spendDate,
    period_end: periodEnd,
    campaign_name: String(input.campaignName || '').trim().slice(0, 120) || null,
    landing_target: String(input.landingTarget || '').trim().slice(0, 80) || null,
    amount,
    tax_amount: taxAmount,
    leads_count: leadsCount,
    notes: String(input.notes || '').trim() || null
  };

  if (input.id) {
    const { data, error } = await adminSupabase
      .from('ad_spends')
      .update(basePayload)
      .eq('id', input.id)
      .select('*')
      .single();
    if (error) {
      if (isMissingRelationError(error, ['ad_spends'])) {
        throw getAcquisitionMigrationError('Tabel ad_spends belum tersedia');
      }
      throw error;
    }

    await logActivity({
      actor_type: 'admin',
      action: 'ad_spend.update',
      entity_type: 'ad_spend',
      entity_id: data.id,
      description: `Memperbarui catatan biaya iklan ${platform} (${spendDate}): Rp ${(amount + taxAmount).toLocaleString('id-ID')}.`
    });
    return data as AdSpend;
  }

  const { data, error } = await adminSupabase
    .from('ad_spends')
    .insert({ ...basePayload, created_by: input.createdBy || 'admin' })
    .select('*')
    .single();
  if (error) {
    if (isMissingRelationError(error, ['ad_spends'])) {
      throw getAcquisitionMigrationError('Tabel ad_spends belum tersedia');
    }
    throw error;
  }

  await logActivity({
    actor_type: 'admin',
    action: 'ad_spend.create',
    entity_type: 'ad_spend',
    entity_id: data.id,
    description: `Mencatat biaya iklan ${platform} (${spendDate}): Rp ${(amount + taxAmount).toLocaleString('id-ID')}.`
  });
  return data as AdSpend;
}

export async function deleteAdSpend(id: string, runtimeEnv?: RuntimeEnv): Promise<void> {
  if (!id) throw new Error('Ad Spend ID is required.');
  const adminSupabase = await getSupabaseAdmin(runtimeEnv);

  const { data: existing } = await adminSupabase
    .from('ad_spends')
    .select('id, platform, spend_date, amount, tax_amount')
    .eq('id', id)
    .maybeSingle();

  const { error } = await adminSupabase.from('ad_spends').delete().eq('id', id);
  if (error) {
    if (isMissingRelationError(error, ['ad_spends'])) {
      throw getAcquisitionMigrationError('Tabel ad_spends belum tersedia');
    }
    throw error;
  }

  const totalNominal = existing ? Number(existing.amount || 0) + Number(existing.tax_amount || 0) : 0;
  await logActivity({
    actor_type: 'admin',
    action: 'ad_spend.delete',
    entity_type: 'ad_spend',
    entity_id: id,
    description: `Menghapus catatan biaya iklan ${existing?.platform || ''} (${existing?.spend_date || id}): Rp ${totalNominal.toLocaleString('id-ID')}.`
  });
}

export async function assignWeddingAcquisition(input: {
  weddingId: string;
  channel?: string | null;
  platform?: string | null;
  fgPartnerId?: string | null;
  fgPartnerNewName?: string | null;
  fgCommission?: string | number | null;
  campaign?: string | null;
  runtimeEnv?: RuntimeEnv;
}): Promise<void> {
  if (!input.weddingId) throw new Error('Wedding ID is required.');

  let resolvedFgId = input.fgPartnerId || null;
  if (input.channel === 'fg' && !resolvedFgId) {
    if (input.fgPartnerNewName?.trim()) {
      const partner = await findOrCreateFgPartner({
        name: input.fgPartnerNewName,
        runtimeEnv: input.runtimeEnv
      });
      resolvedFgId = partner.id;
    } else {
      throw new Error('Pilih partner FG atau masukkan nama FG baru.');
    }
  }

  const normalized = normalizeAcquisitionData({
    channel: input.channel,
    platform: input.platform,
    fgPartnerId: resolvedFgId,
    fgCommission: input.fgCommission,
    campaign: input.campaign
  });

  const adminSupabase = await getSupabaseAdmin(input.runtimeEnv);
  const { data: wedding, error } = await adminSupabase
    .from('weddings')
    .update({
      acquisition_channel: normalized.acquisitionChannel,
      acquisition_platform: normalized.acquisitionPlatform,
      fg_partner_id: normalized.fgPartnerId,
      fg_commission: normalized.fgCommission,
      acquisition_campaign: normalized.acquisitionCampaign
    })
    .eq('id', input.weddingId)
    .select('id, slug')
    .single();

  if (error) {
    if (isMissingColumnError(error, ACQUISITION_WEDDING_COLS)) {
      throw getAcquisitionMigrationError('Kolom acquisition pada tabel weddings belum tersedia');
    }
    throw error;
  }

  await logActivity({
    wedding_id: wedding.id,
    slug: wedding.slug,
    actor_type: 'admin',
    action: 'acquisition.assign',
    description: `Mengatur sumber perolehan '${wedding.slug}' -> ${normalized.acquisitionChannel || 'Belum Diisi'}${normalized.acquisitionPlatform ? ` (${normalized.acquisitionPlatform})` : ''}.`
  });
}

export interface AcquisitionDashboardData {
  schemaMissing: boolean;
  schemaMissingAdSpends: boolean;
  schemaMissingFgPartners: boolean;
  schemaMissingWeddingCols: boolean;
  partners: FgPartner[];
  adSpends: AdSpend[];
  weddings: AcquisitionWeddingItem[];
  metrics: AcquisitionMetricsReport;
}

export async function getAcquisitionDashboardData(options: {
  startDate?: string | null;
  endDate?: string | null;
  includeDraft?: boolean;
  runtimeEnv?: RuntimeEnv;
} = {}): Promise<AcquisitionDashboardData> {
  const adminSupabase = await getSupabaseAdmin(options.runtimeEnv);

  let schemaMissingAdSpends = false;
  let schemaMissingFgPartners = false;
  let schemaMissingWeddingCols = false;

  const fetchWeddingsSafe = async (): Promise<any[]> => {
    const fullCols =
      'id, slug, bride_name, groom_name, groom_full_name, template, status, purchase_price, acquisition_channel, acquisition_platform, fg_partner_id, fg_commission, acquisition_campaign, created_at, deleted_at';
    const fallbackCols =
      'id, slug, bride_name, groom_name, groom_full_name, template, status, purchase_price, created_at, deleted_at';
    const minimalCols =
      'id, slug, bride_name, groom_name, groom_full_name, template, status, created_at, deleted_at';

    try {
      return await fetchAllRows((from, to) =>
        adminSupabase
          .from('weddings')
          .select(fullCols)
          .is('deleted_at', null)
          .order('created_at', { ascending: false })
          .range(from, to) as any
      );
    } catch (error) {
      if (isMissingColumnError(error, ACQUISITION_WEDDING_COLS)) {
        schemaMissingWeddingCols = true;
        try {
          return await fetchAllRows((from, to) =>
            adminSupabase
              .from('weddings')
              .select(fallbackCols)
              .is('deleted_at', null)
              .order('created_at', { ascending: false })
              .range(from, to) as any
          );
        } catch (innerErr) {
          if (!isMissingColumnError(innerErr, ['purchase_price'])) throw innerErr;
          return await fetchAllRows((from, to) =>
            adminSupabase
              .from('weddings')
              .select(minimalCols)
              .is('deleted_at', null)
              .order('created_at', { ascending: false })
              .range(from, to) as any
          );
        }
      }
      if (isMissingColumnError(error, ['purchase_price'])) {
        return await fetchAllRows((from, to) =>
          adminSupabase
            .from('weddings')
            .select(minimalCols)
            .is('deleted_at', null)
            .order('created_at', { ascending: false })
            .range(from, to) as any
        );
      }
      throw error;
    }
  };

  const fetchAdSpendsSafe = async (): Promise<AdSpend[]> => {
    try {
      return await fetchAllRows((from, to) =>
        adminSupabase
          .from('ad_spends')
          .select('*')
          .order('spend_date', { ascending: false })
          .order('created_at', { ascending: false })
          .range(from, to) as any
      );
    } catch (error) {
      if (isMissingRelationError(error, ['ad_spends'])) {
        schemaMissingAdSpends = true;
        return [];
      }
      throw error;
    }
  };

  const [rawWeddings, adSpends, partnersResult, platformSettings] = await Promise.all([
    fetchWeddingsSafe(),
    fetchAdSpendsSafe(),
    listFgPartners({ runtimeEnv: options.runtimeEnv }),
    getPlatformSettings()
  ]);

  if (partnersResult.schemaMissing) {
    schemaMissingFgPartners = true;
  }

  const fgWeddingIds = rawWeddings
    .filter((w: any) => w.acquisition_channel === 'fg' && w.fg_partner_id)
    .map((w: any) => w.id as string);

  const viewsByWedding = new Map<string, number>();
  const fgClicksByWedding = new Map<string, number>();
  const startIso = options.startDate && /^\d{4}-\d{2}-\d{2}$/.test(options.startDate)
    ? `${options.startDate}T00:00:00+08:00`
    : null;
  const endIso = options.endDate && /^\d{4}-\d{2}-\d{2}$/.test(options.endDate)
    ? `${options.endDate}T23:59:59.999+08:00`
    : null;

  if (fgWeddingIds.length > 0) {
    const [viewsRows, fgClickRows] = await Promise.all([
      fetchAllRows((from, to) => {
        let query = adminSupabase
          .from('invitation_views')
          .select('wedding_id')
          .in('wedding_id', fgWeddingIds);
        if (startIso) query = query.gte('created_at', startIso);
        if (endIso) query = query.lte('created_at', endIso);
        return query.range(from, to) as any;
      }),
      fetchAllRows((from, to) => {
        let query = adminSupabase
          .from('invitation_events')
          .select('wedding_id')
          .eq('event_type', 'click_fg_logo')
          .in('wedding_id', fgWeddingIds);
        if (startIso) query = query.gte('created_at', startIso);
        if (endIso) query = query.lte('created_at', endIso);
        return query.range(from, to) as any;
      }).catch(() => [] as any[])
    ]);

    for (const row of viewsRows as any[]) {
      viewsByWedding.set(row.wedding_id, (viewsByWedding.get(row.wedding_id) || 0) + 1);
    }
    for (const row of fgClickRows as any[]) {
      fgClicksByWedding.set(row.wedding_id, (fgClicksByWedding.get(row.wedding_id) || 0) + 1);
    }
  }

  const halfPriceMap = buildTemplateHalfPriceMap(platformSettings.home_template_cards);

  const weddings: AcquisitionWeddingItem[] = rawWeddings.map((w: any) => {
    const isMetatah = Boolean(w.template?.includes('metatah'));
    let coupleName = `${w.groom_name} & ${w.bride_name}`;
    if (w.groom_name === w.bride_name) {
      coupleName = w.groom_full_name || w.groom_name;
    } else if (isMetatah && (w.groom_name?.toLowerCase() === 'metatah' || w.groom_name?.toLowerCase() === 'mepandes')) {
      coupleName = `Upacara ${w.groom_name} ${w.bride_name}`;
    }

    const templateKey = String(w.template || 'noir').trim().toLowerCase();
    const rawPrice = w.purchase_price;
    const purchasePrice =
      rawPrice !== undefined
        ? rawPrice !== null && Number.isFinite(Number(rawPrice))
          ? Number(rawPrice)
          : null
        : (halfPriceMap[templateKey] ?? null);

    return {
      id: w.id,
      slug: w.slug,
      coupleName,
      status: w.status,
      template: w.template,
      purchasePrice,
      acquisitionChannel: w.acquisition_channel || null,
      acquisitionPlatform: w.acquisition_platform || null,
      fgPartnerId: w.fg_partner_id || null,
      fgCommission: Number(w.fg_commission || 0),
      acquisitionCampaign: w.acquisition_campaign || null,
      createdAt: w.created_at,
      viewCount: viewsByWedding.get(w.id) || 0,
      fgLogoClicks: fgClicksByWedding.get(w.id) || 0
    };
  });

  const metrics = computeAcquisitionMetrics({
    weddings,
    adSpends,
    fgPartners: partnersResult.partners,
    startDate: options.startDate,
    endDate: options.endDate,
    includeDraft: options.includeDraft
  });

  return {
    schemaMissing: schemaMissingAdSpends || schemaMissingFgPartners || schemaMissingWeddingCols,
    schemaMissingAdSpends,
    schemaMissingFgPartners,
    schemaMissingWeddingCols,
    partners: partnersResult.partners,
    adSpends,
    weddings,
    metrics
  };
}
