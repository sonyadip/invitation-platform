import { getSupabaseAdmin } from '../lib/supabase-admin';
import { supabase } from '../lib/supabase';
import { logActivity } from './activity-log';
import { normalizeWhatsAppUrl } from '../utils/template-helpers';

export interface TemplateCard {
  key: string;
  name: string;
  price: string;
  promoPrice?: string;
  image?: string;
  category?: 'pernikahan' | 'metatah' | string;
}

export interface PlatformSettings {
  id?: string;
  site_name: string;
  site_tagline: string;
  logo_url: string;
  logo_dark_url: string;
  whatsapp_url: string;
  instagram_url: string;
  email: string;
  facebook_url: string;
  tiktok_url: string;
  youtube_url: string;
  threads_url: string;
  google_maps_url: string;
  home_heading_1: string;
  home_heading_2: string;
  home_heading_3: string;
  home_description: string;
  home_cta_label: string;
  home_templates_eyebrow: string;
  home_templates_heading: string;
  home_booking_eyebrow: string;
  home_booking_heading: string;
  home_booking_description: string;
  home_booking_cta: string;
  home_hero_seal_text: string;
  home_stat_number: string;
  home_stat_label: string;
  home_template_cards: TemplateCard[];
  meta_title: string;
  meta_description: string;
  google_analytics_id?: string;
  google_tag_manager_id?: string;
  updated_at?: string;
}

const TABLE = 'platform_settings';
const SETTINGS_CACHE_TTL_MS = 60_000;

let cachedPlatformSettings: PlatformSettings | null = null;
let cachedPlatformSettingsAt = 0;

/** Clears the in-memory `platform_settings` cache (used after writes and in self-checks). */
export function invalidatePlatformSettingsCache(): void {
  cachedPlatformSettings = null;
  cachedPlatformSettingsAt = 0;
}

const defaults: PlatformSettings = {
  site_name: 'Senadda',
  site_tagline: 'Jasa Pembuatan Undangan Digital Bali',
  logo_url: '/images/senadda-logo.png',
  logo_dark_url: '',
  whatsapp_url: '',
  instagram_url: 'https://www.instagram.com/senadda.id',
  email: '',
  facebook_url: 'https://www.facebook.com/share/1LrF4MW45J/',
  tiktok_url: 'https://www.tiktok.com/@senadda.id',
  youtube_url: '',
  threads_url: 'https://www.threads.com/@senadda.id',
  google_maps_url: 'https://maps.app.goo.gl/FW7H11YMQDid7T9T7',
  home_heading_1: 'Undangan',
  home_heading_2: 'Pernikahan',
  home_heading_3: 'Digital',
  home_description: 'Bagikan momen bahagia lewat undangan pernikahan digital yang simple, clean, dan minimalis.',
  home_cta_label: 'Lihat Koleksi',
  home_templates_eyebrow: 'Koleksi Desain',
  home_templates_heading: 'Pilih Tema.',
  home_booking_eyebrow: 'Langkah Selanjutnya',
  home_booking_heading: 'Siap merancang undangan digital?',
  home_booking_description: 'Konsultasi gratis lewat WhatsApp kalau masih bingung mulai dari mana, memilih tema, atau ingin tanya hal lainnya.',
  home_booking_cta: 'Chat lewat WhatsApp',
  home_hero_seal_text: 'SENADDA • DIGITAL STUDIO BALI • UNDANGAN •',
  home_stat_number: '13+',
  home_stat_label: 'Koleksi\nEksklusif',
  home_template_cards: [
    { key: "memoire", name: "Memoire", category: "pernikahan", price: "Rp 450.000", promoPrice: "Rp 300.000" },
    { key: "lumiere", name: "Lumiere", category: "pernikahan", price: "Rp 450.000", promoPrice: "Rp 300.000" },
    { key: "lumiere-metatah", name: "Lumiere", category: "metatah", price: "Rp 300.000", promoPrice: "Rp 200.000" },
    { key: "lumiere-metatah-v2", name: "Lumiere v2", category: "metatah", price: "Rp 300.000", promoPrice: "Rp 200.000" },
    { key: "nocturne", name: "Nocturne", category: "pernikahan", price: "Rp 450.000", promoPrice: "Rp 300.000" },
    { key: "atelier", name: "Atelier", category: "pernikahan", price: "Rp 450.000", promoPrice: "Rp 300.000" },
    { key: "serenade", name: "Serenade", category: "pernikahan", price: "Rp 450.000", promoPrice: "Rp 300.000" },
    { key: "allure", name: "Allure", category: "pernikahan", price: "Rp 450.000", promoPrice: "Rp 300.000" },
    { key: "editorial", name: "Editorial", category: "pernikahan", price: "Rp 300.000", promoPrice: "Rp 220.000" },
    { key: "deauville", name: "Deauville", category: "pernikahan", price: "Rp 300.000", promoPrice: "Rp 220.000" },
    { key: "terre", name: "Terre", category: "pernikahan", price: "Rp 200.000", promoPrice: "Rp 150.000" },
    { key: "air", name: "Air", category: "pernikahan", price: "Rp 200.000", promoPrice: "Rp 150.000" },
    { key: "noir", name: "Noir", category: "pernikahan", price: "Rp 200.000", promoPrice: "Rp 150.000" },
  ],
  meta_title: 'Senadda - Undangan Digital Bali',
  meta_description: 'Jasa dan platform pembuatan undangan digital simple, clean, dan minimalis di Bali untuk pernikahan, pawiwahan adat Bali, hingga upacara metatah/mepandes. Fitur RSVP WhatsApp & musik.',
  google_analytics_id: 'G-PS8CJGKXWG',
  google_tag_manager_id: '',
};

/**
 * Parse a Rupiah price string (e.g. "Rp 150.000") or number into a non-negative integer.
 */
export function parseRupiahAmount(value?: string | number | null): number {
  if (typeof value === 'number') return Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
  const digits = String(value || '').replace(/\D/g, '');
  return digits ? parseInt(digits, 10) : 0;
}

/**
 * Build a map of template key -> 50% of active homepage promo price (falling back to regular price).
 */
export function buildTemplateHalfPriceMap(cards?: TemplateCard[]): Record<string, number> {
  const result: Record<string, number> = {};
  const merged = [...defaults.home_template_cards, ...(cards || [])];

  for (const card of merged) {
    const key = String(card?.key || '').trim().toLowerCase();
    if (!key) continue;
    const rawPromo = (card as any).promoPrice ?? (card as any).promo_price;
    const basePrice = parseRupiahAmount(rawPromo) || parseRupiahAmount(card.price);
    if (basePrice > 0) {
      result[key] = Math.round(basePrice * 0.5);
    }
  }

  return result;
}

export function getTemplateHalfPrice(template?: string | null, cards?: TemplateCard[]): number | null {
  const key = String(template || 'noir').trim().toLowerCase();
  const map = buildTemplateHalfPriceMap(cards);
  return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : null;
}

/**
 * Read platform settings (public, no auth needed).
 * Always returns a valid object — falls back to defaults if table is empty.
 */
export async function getPlatformSettings(): Promise<PlatformSettings> {
  const now = Date.now();
  if (cachedPlatformSettings && now - cachedPlatformSettingsAt < SETTINGS_CACHE_TTL_MS) {
    return cachedPlatformSettings;
  }

  try {
    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error || !data) return defaults;

    const result = { ...defaults };
    for (const k in data) {
      const key = k as keyof PlatformSettings;
      if (data[key] !== null && data[key] !== undefined && data[key] !== '') {
        if (key === 'home_template_cards' && Array.isArray(data[key]) && data[key].length === 0) {
          continue;
        }
        result[key] = data[key];
      }
    }
    if (result.whatsapp_url) {
      result.whatsapp_url = normalizeWhatsAppUrl(result.whatsapp_url, result.whatsapp_url);
    }
    cachedPlatformSettings = result;
    cachedPlatformSettingsAt = Date.now();
    return result;
  } catch {
    return defaults;
  }
}

/**
 * Normalizes platform settings input fields before persistence.
 */
export function normalizePlatformSettingsInput(
  input: Partial<PlatformSettings>
): Partial<PlatformSettings> {
  const normalized = { ...input };
  if (typeof normalized.whatsapp_url === 'string') {
    const trimmedWa = normalized.whatsapp_url.trim();
    normalized.whatsapp_url = trimmedWa
      ? normalizeWhatsAppUrl(trimmedWa, trimmedWa)
      : '';
  }
  for (const field of ['threads_url', 'google_maps_url', 'home_booking_description'] as const) {
    if (typeof normalized[field] === 'string') {
      normalized[field] = normalized[field].trim();
    }
  }
  return normalized;
}

/**
 * Upsert platform settings (admin only).
 */
export async function savePlatformSettings(
  input: Partial<PlatformSettings>,
  runtimeEnv?: Record<string, string | undefined>
): Promise<void> {
  const supabaseAdmin = await getSupabaseAdmin(runtimeEnv);

  const { data: existing } = await supabaseAdmin
    .from(TABLE)
    .select('id')
    .limit(1)
    .maybeSingle();

  const payload = {
    ...normalizePlatformSettingsInput(input),
    updated_at: new Date().toISOString()
  };

  if (existing?.id) {
    const { error } = await supabaseAdmin
      .from(TABLE)
      .update(payload)
      .eq('id', existing.id);
    if (error) {
      const legacyCols = ['google_analytics_id', 'google_tag_manager_id'] as const;
      const footerCols = ['threads_url', 'google_maps_url', 'home_booking_description'] as const;
      const missingFooter = footerCols.find((col) => error.message?.includes(col));
      const missingLegacy = legacyCols.find((col) => error.message?.includes(col));

      if (missingFooter || missingLegacy) {
        const fallback: Record<string, unknown> = { ...payload };
        const colsToStrip = missingFooter ? footerCols : legacyCols;
        for (const col of colsToStrip) delete fallback[col];
        await supabaseAdmin.from(TABLE).update(fallback).eq('id', existing.id);
        invalidatePlatformSettingsCache();
        throw new Error(
          missingFooter
            ? `Pengaturan utama tersimpan, tetapi kolom ${missingFooter} belum dibuat di Supabase. Jalankan migration db/migrations/20270101_footer_settings_fields.sql.`
            : 'Kolom google_analytics_id belum dibuat di database Supabase. Silakan jalankan file SQL migration di db/migrations.'
        );
      }
      throw new Error(`Failed to update platform settings: ${error.message}`);
    }
  } else {
    const { error } = await supabaseAdmin
      .from(TABLE)
      .insert(payload);
    if (error) throw new Error(`Failed to create platform settings: ${error.message}`);
  }

  invalidatePlatformSettingsCache();

  await logActivity({
    actor_type: 'admin',
    action: 'platform.update',
    entity_type: 'platform',
    description: 'Platform settings updated by admin.',
    metadata: {
      site_name: input.site_name,
      updated_fields: Object.keys(input)
    }
  }, runtimeEnv);
}
