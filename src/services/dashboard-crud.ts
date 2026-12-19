import { getSupabaseAdmin } from '../lib/supabase-admin';
import type { LoveStoryItem, SectionToggles, ThemeConfig } from '../types';
import { formatSafeExternalUrl, sanitizeSvgMarkup } from '../utils/security';
import {
  isMissingColumnError,
  normalizeAndValidateGiftEntry,
  normalizeCoverSliderUrls,
  normalizeParentDeceasedStyle,
  parseRsvpMaxGuestsInput,
  stripCoverFromSliderImages,
  type ParentDeceasedStyle
} from '../utils/template-helpers';
import { normalizeAcquisitionData } from '../utils/acquisition';
import { findOrCreateFgPartner, getFgPartnerById } from './acquisition';
import { logActivity } from './activity-log';
import { captureRevisionSnapshot } from './revision';
import {
  buildDefaultWaTemplates,
  hasCustomWaTemplates,
  normalizeWaTemplateReligion,
  resolveWaTemplates
} from '../utils/wa-templates';
import {
  deleteFromR2,
  extractR2Key,
  findSupabaseStorageUrl,
  isR2StorageConfigured,
  isSupabaseFallbackAllowed,
  uploadToR2,
  type RuntimeEnv
} from './r2-storage';

export interface InvitationFormInput {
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
  template: string;
  status: string;
  purchasePrice: number | null;
  acquisitionChannel?: string | null;
  acquisitionPlatform?: string | null;
  fgPartnerId?: string | null;
  fgPartnerNewName?: string | null;
  fgCommission?: number | null;
  acquisitionCampaign?: string | null;
  applyFgInstagramCredit?: boolean;
  applyFgPartnerLogo?: boolean;
  rsvpEnabled: boolean;
  musicEnabled: boolean;
  countdownEnabled: boolean;
  galleryEnabled: boolean;
  wishesEnabled: boolean;
  giftEnabled: boolean;
  storyEnabled: boolean;
  viewCounterEnabled: boolean;
  videoEnabled: boolean;
  heroVideoEnabled: boolean;
  coverSlideshowEnabled: boolean;
  introAnimationEnabled: boolean;
  maintenanceMode: boolean;
  passwordProtectionEnabled: boolean;
  accessPassword: string | null;
  doubleEventEnabled: boolean;
  privateGuestOnly: boolean;
  hideGuestWithoutTo: boolean;
  eventALabel: string | null;
  eventBLabel: string | null;
  eventSessionLabels: string[];
  eventSessionQuotas: Array<number | null>;
  clientPassword: string | null;
  expirationDate: string | null;
  heroVideoUrl: string | null;
  heroImageUrl: string | null;
  ogImageUrl: string | null;
  brideImageUrl: string | null;
  groomImageUrl: string | null;
  logoImageUrl: string | null;
  fgLogoImageUrl: string | null;
  fgLogoLabel: string | null;
  fgLogoLinkUrl: string | null;
  fgLogoColorMode: 'original' | 'white';
  closingImageUrl: string | null;
  eventImageUrl: string | null;
  rsvpImageUrl: string | null;
  countdownImageUrl: string | null;
  sliderImageUrls: string[];
  coverSliderImageUrls: string[];
  galleryImageUrls: string[];
  galleryVideoUrls: string[];
  instagramUrl: string | null;
  groomInstagramUrl: string | null;
  brideInstagramUrl: string | null;
  groomFatherName: string | null;
  groomMotherName: string | null;
  groomChildNumber: string | null;
  groomAddress: string | null;
  brideFatherName: string | null;
  brideMotherName: string | null;
  brideChildNumber: string | null;
  brideAddress: string | null;
  parentDeceasedStyle: ParentDeceasedStyle;
  giftDescription: string | null;
  rsvpDescription: string | null;
  rsvpMaxGuests: number | null;
  thankYouMessage: string | null;
  heroEyebrow: string | null;
  introVerse: string | null;
  introVerseSource: string | null;
  introVerseSecondary: string | null;
  introVerseSecondarySource: string | null;
  waTemplateReligion: string;
  applyWaTemplatePreset: boolean;
  customCss: string | null;
  events: InvitationEventInput[];
  gifts: InvitationGiftInput[];
  story: LoveStoryItem[];
  heroImageFile: File | null;
  ogImageFile: File | null;
  brideImageFile: File | null;
  groomImageFile: File | null;
  logoImageFile: File | null;
  fgLogoImageFile: File | null;
  closingImageFile: File | null;
  eventImageFile: File | null;
  rsvpImageFile: File | null;
  countdownImageFile: File | null;
  sliderImageFiles: File[];
  coverSliderImageFiles: File[];
  galleryImageFiles: File[];
  musicFile: File | null;
}

export interface InvitationEventInput {
  name: string;
  date: string;
  startTime: string;
  endTime: string;
  venueName: string;
  venueAddress: string;
  mapsUrl: string;
}

export interface InvitationGiftInput {
  bankName: string;
  accountNumber: string;
  accountName: string;
  qrisUrl: string | null;
  qrisFile?: File | null;
}

export const storageBucket =
  (typeof process !== 'undefined' ? process.env.SUPABASE_STORAGE_BUCKET : '') ||
  (import.meta as any).env?.SUPABASE_STORAGE_BUCKET ||
  'invitation-images';
const maxUploadBytes = Number(
  (typeof process !== 'undefined' ? process.env.MAX_IMAGE_UPLOAD_MB : '') ||
  (import.meta as any).env?.MAX_IMAGE_UPLOAD_MB ||
  5
) * 1024 * 1024;
const allowedImageTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'image/svg+xml'];
const allowedAudioTypes = ['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/ogg', 'audio/aac', 'audio/m4a', 'audio/x-m4a', 'audio/webm'];

export const defaultThemeConfig: ThemeConfig = {
  theme: {
    primaryColor: '#ffffff',
    secondaryColor: '#111111',
    textColor: '#ffffff',
    bgColor: '#111111',
    fontHeading: 'CVR',
    fontBody: 'Josefin Sans'
  },
  layout: {
    heroStyle: 'centered',
    galleryColumns: 3
  }
};

export function toDashboardError(error: any, context: string) {
  if (!error) return new Error(context);
  if (error instanceof Error) return error;
  if (error.code === '42703' || String(error.message || '').includes('purchase_price')) {
    return new Error(
      'The purchase_price column is not available in Supabase yet. Run db/migrations/20261120_add_purchase_price.sql in the Supabase SQL Editor first.'
    );
  }

  const parts = [
    context,
    error.message,
    error.details,
    error.hint,
    error.code ? `code: ${error.code}` : ''
  ].filter(Boolean);

  return new Error(parts.join(' - '));
}

export function formatInstagramUrl(val: string | null): string | null {
  if (!val) return null;
  val = val.trim();
  if (!val) return null;
  if (val.startsWith('http://') || val.startsWith('https://')) return val;
  if (val.startsWith('@')) return `https://www.instagram.com/${val.substring(1)}`;
  return `https://www.instagram.com/${val}`;
}

export function sanitizeCustomCss(raw: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(/<\/?style[^>]*>?/gi, '').trim();
  return cleaned || null;
}

export function parseInvitationForm(formData: FormData): InvitationFormInput {
  const value = (name: string) => String(formData.get(name) || '').trim();
  const nullableValue = (name: string) => value(name) || null;
  const checked = (name: string) => formData.get(name) === 'on';
  const fileValue = (name: string) => {
    const file = formData.get(name);
    return file && isUploadFile(file) ? file : null;
  };
  const fileList = (name: string) => formData
    .getAll(name)
    .filter(isUploadFile);
  const textareaList = (name: string) => value(name)
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean);
  const dateValue = (name: string) => {
    const raw = value(name);
    return raw ? new Date(raw).toISOString() : '';
  };
  const nullableDateValue = (name: string) => {
    const raw = value(name);
    return raw ? new Date(raw).toISOString() : null;
  };
  const values = (name: string) => formData
    .getAll(name)
    .map((item) => String(item || '').trim());
  const eventNames = values('eventName');
  const eventDates = values('eventDate');
  const eventStartTimes = values('eventStartTime');
  const eventEndTimes = values('eventEndTime');
  const eventVenueNames = values('eventVenueName');
  const eventVenueAddresses = values('eventVenueAddress');
  const eventMapsUrls = values('eventMapsUrl');
  const eventSessionLabelValues = values('eventSessionLabel');
  const eventSessionQuotaValues = values('eventSessionQuota');
  const storyYears = values('storyYear');
  const storyTitles = values('storyTitle');
  const storyDescriptions = values('storyDescription');
  const giftBankNames = values('giftBankName');
  const giftAccountNumbers = values('giftAccountNumber');
  const giftAccountNames = values('giftAccountName');
  const giftQrisUrls = values('giftQrisUrl');
  const giftQrisFiles = formData.getAll('giftQrisFile');
  const sliderImageUrlValues = values('sliderImageUrl');
  const coverSliderImageUrlValues = values('coverSliderImageUrl');
  const galleryImageUrlValues = values('galleryImageUrl');
  const galleryVideoUrlValues = values('galleryVideoUrl');
  const rawEventsWithLabels = eventNames
    .map((name, index) => ({
      event: {
        name,
        date: eventDates[index] ? new Date(eventDates[index]).toISOString() : '',
        startTime: eventStartTimes[index] || '',
        endTime: eventEndTimes[index] || '',
        venueName: eventVenueNames[index] || '',
        venueAddress: eventVenueAddresses[index] || '',
        mapsUrl: eventMapsUrls[index] || ''
      },
      sessionLabel: eventSessionLabelValues[index] || '',
      sessionQuota: (() => {
        const raw = eventSessionQuotaValues[index];
        if (!raw) return null;
        const n = Number(raw);
        return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
      })()
    }))
    .filter(({ event }) => event.name || event.date || event.venueName || event.venueAddress || event.mapsUrl);
  const events = rawEventsWithLabels.map(({ event }) => event);
  const eventSessionLabels = rawEventsWithLabels.map(({ sessionLabel }) => sessionLabel);
  const eventSessionQuotas = rawEventsWithLabels.map(({ sessionQuota }) => sessionQuota);
  if (!eventSessionLabels.some(Boolean)) {
    const legacyA = nullableValue('eventALabel') || '';
    const legacyB = nullableValue('eventBLabel') || '';
    if (legacyA || legacyB) {
      eventSessionLabels[0] = legacyA;
      if (events.length > 1 || legacyB) eventSessionLabels[1] = legacyB;
    }
  }
  // When events span different dates (e.g., past Akad + upcoming Ngunduh Mantu), anchor countdown to reception unless Double Event mode assigns Event A explicitly.
  const firstEventDay = events[0]?.date ? events[0].date.slice(0, 10) : '';
  const hasMultiDayEvents = !checked('doubleEventEnabled') && events.length > 1 && events.some((event) => event.date && event.date.slice(0, 10) !== firstEventDay);
  const primaryEvent = hasMultiDayEvents
    ? (events.find((event) => /resepsi|ngunduh/i.test(event.name)) || events[events.length - 1] || events[0])
    : events[0];
  const story = storyTitles
    .map((title, index) => ({
      ...(storyYears[index] ? { year: storyYears[index] } : {}),
      title,
      description: storyDescriptions[index] || ''
    }))
    .filter((item) => item.title || item.description);
  const maxGiftRows = Math.max(
    giftBankNames.length,
    giftAccountNumbers.length,
    giftAccountNames.length,
    giftQrisUrls.length,
    giftQrisFiles.length
  );
  const gifts = Array.from({ length: maxGiftRows }, (_, index) => {
    const rawBank = (giftBankNames[index] || '').trim();
    const rawAccountNumber = (giftAccountNumbers[index] || '').trim();
    const rawAccountName = (giftAccountNames[index] || '').trim();
    const rawQrisUrl = (giftQrisUrls[index] || '').trim() || null;
    const rawFile = giftQrisFiles[index];
    const qrisFile = rawFile && isUploadFile(rawFile) ? rawFile : null;
    return {
      bankName: rawBank || (rawQrisUrl || qrisFile ? 'QRIS' : ''),
      accountNumber: rawAccountNumber,
      accountName: rawAccountName,
      qrisUrl: rawQrisUrl,
      qrisFile
    };
  }).filter((gift) => gift.bankName || gift.accountNumber || gift.accountName || gift.qrisUrl || gift.qrisFile);

  const rawPurchasePrice = value('purchasePrice');
  const purchasePrice = rawPurchasePrice === '' ? null : Number(rawPurchasePrice);
  const rawFgCommission = value('fgCommission');
  const fgCommission = rawFgCommission === '' ? null : Number(rawFgCommission);
  const rawRsvpMaxGuests = value('rsvpMaxGuests');
  const rsvpMaxGuests = rawRsvpMaxGuests === '' ? null : Number(rawRsvpMaxGuests);

  return {
    slug: value('slug'),
    brideName: value('brideName'),
    groomName: value('groomName'),
    brideFullName: value('brideFullName'),
    groomFullName: value('groomFullName'),
    weddingDate: primaryEvent?.date || dateValue('weddingDate'),
    venueName: primaryEvent?.venueName || value('venueName'),
    venueAddress: primaryEvent?.venueAddress || value('venueAddress'),
    mapsUrl: primaryEvent?.mapsUrl || value('mapsUrl'),
    musicUrl: nullableValue('musicUrl'),
    template: value('template') || 'noir',
    status: value('status') || 'draft',
    purchasePrice,
    acquisitionChannel: nullableValue('acquisitionChannel'),
    acquisitionPlatform: nullableValue('acquisitionPlatform'),
    fgPartnerId: nullableValue('fgPartnerId'),
    fgPartnerNewName: nullableValue('fgPartnerNewName'),
    fgCommission,
    acquisitionCampaign: nullableValue('acquisitionCampaign'),
    applyFgInstagramCredit: formData.has('applyFgInstagramCredit') ? checked('applyFgInstagramCredit') : true,
    applyFgPartnerLogo: checked('applyFgPartnerLogo'),
    rsvpEnabled: checked('rsvpEnabled'),
    musicEnabled: checked('musicEnabled'),
    countdownEnabled: checked('countdownEnabled'),
    galleryEnabled: checked('galleryEnabled'),
    wishesEnabled: checked('wishesEnabled'),
    giftEnabled: checked('giftEnabled'),
    storyEnabled: checked('storyEnabled'),
    viewCounterEnabled: checked('viewCounterEnabled'),
    videoEnabled: checked('videoEnabled'),
    heroVideoEnabled: checked('heroVideoEnabled'),
    coverSlideshowEnabled: checked('coverSlideshowEnabled'),
    introAnimationEnabled: checked('introAnimationEnabled'),
    maintenanceMode: checked('maintenanceMode'),
    passwordProtectionEnabled: checked('passwordProtectionEnabled'),
    accessPassword: nullableValue('accessPassword'),
    doubleEventEnabled: checked('doubleEventEnabled'),
    privateGuestOnly: checked('privateGuestOnly'),
    hideGuestWithoutTo: checked('hideGuestWithoutTo'),
    eventALabel: (eventSessionLabels[0] || '').trim() || nullableValue('eventALabel'),
    eventBLabel: (eventSessionLabels[1] || '').trim() || nullableValue('eventBLabel'),
    eventSessionLabels,
    eventSessionQuotas,
    clientPassword: nullableValue('clientPassword'),
    expirationDate: nullableDateValue('expirationDate') || (() => {
      const targetDate = primaryEvent?.date || events[0]?.date;
      if (targetDate) {
        const d = new Date(targetDate);
        d.setMonth(d.getMonth() + 3);
        return d.toISOString();
      }
      return null;
    })(),
    heroVideoUrl: nullableValue('heroVideoUrl'),
    heroImageUrl: nullableValue('heroImageUrl'),
    ogImageUrl: nullableValue('ogImageUrl'),
    brideImageUrl: nullableValue('brideImageUrl'),
    groomImageUrl: nullableValue('groomImageUrl'),
    logoImageUrl: nullableValue('logoImageUrl'),
    fgLogoImageUrl: nullableValue('fgLogoImageUrl'),
    fgLogoLabel: nullableValue('fgLogoLabel'),
    fgLogoLinkUrl: formatSafeExternalUrl(nullableValue('fgLogoLinkUrl')),
    fgLogoColorMode: value('fgLogoColorMode') === 'white' ? 'white' : 'original',
    closingImageUrl: nullableValue('closingImageUrl'),
    eventImageUrl: nullableValue('eventImageUrl'),
    rsvpImageUrl: nullableValue('rsvpImageUrl'),
    countdownImageUrl: nullableValue('countdownImageUrl'),
    sliderImageUrls: sliderImageUrlValues.filter(Boolean),
    coverSliderImageUrls: coverSliderImageUrlValues.filter(Boolean),
    galleryImageUrls: galleryImageUrlValues.filter(Boolean),
    galleryVideoUrls: galleryVideoUrlValues.filter(Boolean),
    instagramUrl: formatInstagramUrl(nullableValue('instagramUrl')),
    groomInstagramUrl: formatInstagramUrl(nullableValue('groomInstagramUrl')),
    brideInstagramUrl: formatInstagramUrl(nullableValue('brideInstagramUrl')),
    groomFatherName: nullableValue('groomFatherName'),
    groomMotherName: nullableValue('groomMotherName'),
    groomChildNumber: nullableValue('groomChildNumber'),
    groomAddress: nullableValue('groomAddress'),
    brideFatherName: nullableValue('brideFatherName'),
    brideMotherName: nullableValue('brideMotherName'),
    brideChildNumber: nullableValue('brideChildNumber'),
    brideAddress: nullableValue('brideAddress'),
    parentDeceasedStyle: normalizeParentDeceasedStyle(nullableValue('parentDeceasedStyle')),
    giftDescription: nullableValue('giftDescription'),
    rsvpDescription: nullableValue('rsvpDescription'),
    rsvpMaxGuests,
    thankYouMessage: nullableValue('thankYouMessage'),
    heroEyebrow: nullableValue('heroEyebrow'),
    introVerse: nullableValue('introVerse'),
    introVerseSource: nullableValue('introVerseSource'),
    introVerseSecondary: nullableValue('introVerseSecondary'),
    introVerseSecondarySource: nullableValue('introVerseSecondarySource'),
    waTemplateReligion: normalizeWaTemplateReligion(nullableValue('waTemplateReligion')),
    applyWaTemplatePreset: checked('applyWaTemplatePreset'),
    customCss: sanitizeCustomCss(nullableValue('customCss')),
    events,
    gifts,
    story,
    heroImageFile: fileValue('heroImageFile'),
    ogImageFile: fileValue('ogImageFile'),
    brideImageFile: fileValue('brideImageFile'),
    groomImageFile: fileValue('groomImageFile'),
    logoImageFile: fileValue('logoImageFile'),
    fgLogoImageFile: fileValue('fgLogoImageFile'),
    closingImageFile: fileValue('closingImageFile'),
    eventImageFile: fileValue('eventImageFile'),
    rsvpImageFile: fileValue('rsvpImageFile'),
    countdownImageFile: fileValue('countdownImageFile'),
    sliderImageFiles: fileList('sliderImageFiles'),
    coverSliderImageFiles: fileList('coverSliderImageFiles'),
    galleryImageFiles: fileList('galleryImageFiles'),
    musicFile: fileValue('musicFile')
  };
}

export function validateInvitationForm(input: InvitationFormInput) {
  const isPublished = input.status === 'published';
  const required = [
    ['slug', input.slug],
    ['bride name', input.brideName],
    ['groom name', input.groomName],
    ['bride full name', input.brideFullName],
    ['groom full name', input.groomFullName],
    ['wedding date', input.weddingDate],
    ['venue name or address', input.venueName || input.venueAddress],
    ...(isPublished ? [['maps URL', input.mapsUrl]] : [])
  ];

  for (const [label, value] of required) {
    if (!value) throw new Error(`${label} is required.`);
  }

  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.slug)) {
    throw new Error('Slug must use lowercase letters, numbers, and hyphens only.');
  }

  if (input.purchasePrice !== null && (!Number.isFinite(input.purchasePrice) || input.purchasePrice < 0)) {
    throw new Error('Purchase price must be a non-negative number.');
  }

  if (input.fgCommission !== undefined && input.fgCommission !== null && (!Number.isFinite(input.fgCommission) || input.fgCommission < 0)) {
    throw new Error('FG commission must be a non-negative number.');
  }

  parseRsvpMaxGuestsInput(input.rsvpMaxGuests);

  if (!input.events.length) {
    throw new Error('At least one event is required.');
  }

  input.events.forEach((event, index) => {
    const eventNumber = index + 1;
    const requiredEventFields = [
      [`event ${eventNumber} name`, event.name],
      [`event ${eventNumber} date`, event.date],
      [`event ${eventNumber} venue name or address`, event.venueName || event.venueAddress],
      ...(isPublished ? [[`event ${eventNumber} maps URL`, event.mapsUrl]] : [])
    ];

    for (const [label, value] of requiredEventFields) {
      if (!value) throw new Error(`${label} is required.`);
    }
  });

  input.story.forEach((story, index) => {
    const storyNumber = index + 1;
    if (!story.title) throw new Error(`story ${storyNumber} title is required.`);
    if (!story.description) throw new Error(`story ${storyNumber} description is required.`);
  });

  input.gifts.forEach((gift, index) => {
    normalizeAndValidateGiftEntry(
      {
        bankName: gift.bankName,
        accountNumber: gift.accountNumber,
        accountName: gift.accountName,
        qrisUrl: gift.qrisUrl,
        hasQrisFile: Boolean(gift.qrisFile && isUploadFile(gift.qrisFile))
      },
      index
    );
  });
}

export function isUploadFile(value: FormDataEntryValue): value is File {
  return typeof value === 'object' &&
    value !== null &&
    'name' in value &&
    'size' in value &&
    typeof (value as File).name === 'string' &&
    Number((value as File).size) > 0;
}

function fileExtension(file: File) {
  const byType: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'image/avif': 'avif',
    'image/svg+xml': 'svg'
  };
  const extension = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '');
  return byType[file.type] || extension || 'jpg';
}

export function isSvgUpload(file: Pick<File, 'name' | 'type'>): boolean {
  return file.type === 'image/svg+xml' || /\.svg$/i.test(file.name || '');
}

export async function prepareMediaPayload(
  file: File,
  contentType: string
): Promise<{ buffer: ArrayBuffer; blob: File | Blob; contentType: string }> {
  if (isSvgUpload(file) || contentType === 'image/svg+xml') {
    const cleanSvg = sanitizeSvgMarkup(await file.text());
    const bytes = new TextEncoder().encode(cleanSvg);
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    return {
      buffer,
      blob: new Blob([bytes], { type: 'image/svg+xml' }),
      contentType: 'image/svg+xml'
    };
  }

  return {
    buffer: await file.arrayBuffer(),
    blob: file,
    contentType
  };
}

function validateImageFile(file: File) {
  if (!allowedImageTypes.includes(file.type) && !isSvgUpload(file)) {
    throw new Error(`Unsupported image type for ${file.name}. Use JPG, PNG, WebP, GIF, AVIF, or SVG.`);
  }

  if (file.size > maxUploadBytes) {
    const maxMb = Math.round(maxUploadBytes / 1024 / 1024);
    throw new Error(`${file.name} is too large. Maximum image upload is ${maxMb} MB.`);
  }
}

function validateAudioFile(file: File) {
  if (!allowedAudioTypes.includes(file.type) && !file.name.match(/\.(mp3|wav|ogg|aac|m4a|webm)$/i)) {
    throw new Error(`Unsupported audio type for ${file.name}. Use MP3, WAV, OGG, AAC, M4A, or WebM.`);
  }

  const maxAudioBytes = 5 * 1024 * 1024;
  if (file.size > maxAudioBytes) {
    throw new Error(`${file.name} is too large (${(file.size / 1024 / 1024).toFixed(1)} MB). Maximum audio upload is 5 MB.`);
  }
}

export async function ensureStorageBucket(supabase: Awaited<ReturnType<typeof getSupabaseAdmin>>) {
  const { data: bucket, error: getBucketError } = await supabase.storage.getBucket(storageBucket);
  
  if (!getBucketError && bucket) {
    await supabase.storage.updateBucket(storageBucket, {
      public: true,
      fileSizeLimit: 20 * 1024 * 1024,
      allowedMimeTypes: null as any
    }).catch(() => {});
    return;
  }

  const { error: createBucketError } = await supabase.storage.createBucket(storageBucket, {
    public: true,
    fileSizeLimit: 20 * 1024 * 1024
  });

  if (createBucketError && !String(createBucketError.message || '').toLowerCase().includes('already exists')) {
    throw toDashboardError(createBucketError, 'Failed to prepare storage bucket.');
  }
}

export function sanitizeFileName(fileName: string, fallbackExt = '') {
  const lastDotIndex = fileName.lastIndexOf('.');
  const rawBase = lastDotIndex !== -1 ? fileName.substring(0, lastDotIndex) : fileName;
  const rawExt = lastDotIndex !== -1 ? fileName.substring(lastDotIndex + 1) : fallbackExt;

  const cleanBase = rawBase
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9_-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '') || 'file';

  const cleanExt = (rawExt || fallbackExt)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]/g, '');

  return cleanExt ? `${cleanBase}.${cleanExt}` : cleanBase;
}

export class R2RequiredError extends Error {
  readonly status = 503;
  constructor(message = 'Cloudflare R2 storage is not configured on this runtime. Refusing fallback to Supabase Storage.') {
    super(message);
    this.name = 'R2RequiredError';
  }
}

export async function storeMediaObject(params: {
  supabase: Awaited<ReturnType<typeof getSupabaseAdmin>>;
  bucket?: string;
  key: string;
  buffer: ArrayBuffer;
  blob: File | Blob;
  contentType: string;
  runtimeEnv?: RuntimeEnv;
}): Promise<string> {
  if (isR2StorageConfigured(params.runtimeEnv)) {
    return await uploadToR2(params.key, params.buffer, params.contentType, params.runtimeEnv);
  }

  if (!isSupabaseFallbackAllowed(params.runtimeEnv)) {
    throw new R2RequiredError();
  }

  const bucket = params.bucket || storageBucket;
  await ensureStorageBucket(params.supabase);

  const { error: uploadError } = await params.supabase
    .storage
    .from(bucket)
    .upload(params.key, params.blob, {
      cacheControl: '31536000, immutable',
      upsert: true,
      contentType: params.contentType
    });

  if (uploadError) throw toDashboardError(uploadError, `Failed to upload ${params.key}.`);

  const { data } = params.supabase.storage.from(bucket).getPublicUrl(params.key);
  return data.publicUrl;
}

export async function uploadImageFile(
  supabase: Awaited<ReturnType<typeof getSupabaseAdmin>>,
  slug: string,
  scope: string,
  file: File,
  runtimeEnv?: RuntimeEnv,
  fileNamePrefix?: string
) {
  validateImageFile(file);

  const cleanName = sanitizeFileName(file.name, fileExtension(file));
  const objectName = fileNamePrefix ? `${fileNamePrefix}-${cleanName}` : cleanName;
  const path = [slug, scope, objectName].join('/');
  const prepared = await prepareMediaPayload(file, file.type || (isSvgUpload(file) ? 'image/svg+xml' : 'image/webp'));

  return storeMediaObject({
    supabase,
    key: path,
    buffer: prepared.buffer,
    blob: prepared.blob,
    contentType: prepared.contentType,
    runtimeEnv
  });
}

async function uploadAudioFile(
  supabase: Awaited<ReturnType<typeof getSupabaseAdmin>>,
  slug: string,
  file: File,
  runtimeEnv?: RuntimeEnv
) {
  validateAudioFile(file);

  const ext = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp3';
  const cleanName = sanitizeFileName(file.name, ext);
  const path = [slug, 'music', cleanName].join('/');
  const arrayBuffer = await file.arrayBuffer();

  return storeMediaObject({
    supabase,
    key: path,
    buffer: arrayBuffer,
    blob: file,
    contentType: file.type || 'audio/mpeg',
    runtimeEnv
  });
}

async function resolveUploadedImages(
  supabase: Awaited<ReturnType<typeof getSupabaseAdmin>>,
  input: InvitationFormInput,
  runtimeEnv?: RuntimeEnv
): Promise<InvitationFormInput> {
  const [
    heroImageUrl,
    ogImageUrl,
    brideImageUrl,
    groomImageUrl,
    logoImageUrl,
    fgLogoImageUrl,
    closingImageUrl,
    eventImageUrl,
    rsvpImageUrl,
    countdownImageUrl,
    sliderImageUrls,
    coverSliderImageUrls,
    galleryImageUrls,
    musicUrl
  ] = await Promise.all([
    input.heroImageFile
      ? uploadImageFile(supabase, input.slug, 'hero', input.heroImageFile, runtimeEnv)
      : Promise.resolve(input.heroImageUrl),
    input.ogImageFile
      ? uploadImageFile(supabase, input.slug, 'og', input.ogImageFile, runtimeEnv)
      : Promise.resolve(input.ogImageUrl),
    input.brideImageFile
      ? uploadImageFile(supabase, input.slug, 'couple', input.brideImageFile, runtimeEnv)
      : Promise.resolve(input.brideImageUrl),
    input.groomImageFile
      ? uploadImageFile(supabase, input.slug, 'couple', input.groomImageFile, runtimeEnv)
      : Promise.resolve(input.groomImageUrl),
    input.logoImageFile
      ? uploadImageFile(supabase, input.slug, 'logo', input.logoImageFile, runtimeEnv)
      : Promise.resolve(input.logoImageUrl),
    input.fgLogoImageFile
      ? uploadImageFile(supabase, input.slug, 'fg-logo', input.fgLogoImageFile, runtimeEnv)
      : Promise.resolve(input.fgLogoImageUrl),
    input.closingImageFile
      ? uploadImageFile(supabase, input.slug, 'closing', input.closingImageFile, runtimeEnv)
      : Promise.resolve(input.closingImageUrl),
    input.eventImageFile
      ? uploadImageFile(supabase, input.slug, 'event', input.eventImageFile, runtimeEnv)
      : Promise.resolve(input.eventImageUrl),
    input.rsvpImageFile
      ? uploadImageFile(supabase, input.slug, 'rsvp', input.rsvpImageFile, runtimeEnv)
      : Promise.resolve(input.rsvpImageUrl),
    input.countdownImageFile
      ? uploadImageFile(supabase, input.slug, 'countdown', input.countdownImageFile, runtimeEnv)
      : Promise.resolve(input.countdownImageUrl),
    Promise.all((input.sliderImageFiles || []).map((file) => uploadImageFile(supabase, input.slug, 'slider', file, runtimeEnv))),
    Promise.all((input.coverSliderImageFiles || []).map((file) => uploadImageFile(supabase, input.slug, 'cover-slider', file, runtimeEnv))),
    Promise.all((input.galleryImageFiles || []).map((file) => uploadImageFile(supabase, input.slug, 'gallery', file, runtimeEnv))),
    input.musicFile
      ? uploadAudioFile(supabase, input.slug, input.musicFile, runtimeEnv)
      : Promise.resolve(input.musicUrl)
  ]);

  const uploadTimestamp = Date.now();
  const resolvedGifts = await Promise.all(
    (input.gifts || []).map(async (gift, index) => {
      if (gift.qrisFile && isUploadFile(gift.qrisFile)) {
        const uploadedQrUrl = await uploadImageFile(
          supabase,
          input.slug,
          'qris',
          gift.qrisFile,
          runtimeEnv,
          `gift-${index + 1}-${uploadTimestamp}`
        );
        return {
          ...gift,
          bankName: gift.bankName || 'QRIS',
          qrisUrl: uploadedQrUrl,
          qrisFile: null
        };
      }
      return {
        ...gift,
        bankName: gift.bankName || (gift.qrisUrl ? 'QRIS' : ''),
        qrisFile: null
      };
    })
  );

  return {
    ...input,
    heroImageUrl,
    ogImageUrl,
    brideImageUrl,
    groomImageUrl,
    logoImageUrl,
    fgLogoImageUrl,
    closingImageUrl,
    eventImageUrl,
    rsvpImageUrl,
    countdownImageUrl,
    musicUrl,
    gifts: resolvedGifts,
    sliderImageUrls: [
      ...(input.sliderImageUrls || []),
      ...sliderImageUrls
    ],
    coverSliderImageUrls: [
      ...(input.coverSliderImageUrls || []),
      ...coverSliderImageUrls
    ],
    galleryImageUrls: [
      ...(input.galleryImageUrls || []),
      ...galleryImageUrls
    ]
  };
}

function cloneThemeConfig(themeConfig: any): ThemeConfig {
  return JSON.parse(JSON.stringify(themeConfig || defaultThemeConfig));
}

export function buildThemeConfig(baseThemeConfig: any, input: InvitationFormInput): ThemeConfig {
  const themeConfig = cloneThemeConfig(baseThemeConfig);
  themeConfig.theme = themeConfig.theme || defaultThemeConfig.theme;
  themeConfig.layout = themeConfig.layout || defaultThemeConfig.layout;

  const filteredSliderImages = stripCoverFromSliderImages(input.sliderImageUrls, [
    input.heroImageUrl,
    themeConfig.assets?.coverImage
  ]);
  const cleanedCoverSliderImages = normalizeCoverSliderUrls(input.coverSliderImageUrls);

  const assets = {
    ...(themeConfig.assets || {}),
    heroVideo: input.heroVideoUrl || undefined,
    coverImage: input.heroImageUrl || undefined,
    heroImage: input.heroImageUrl || undefined,
    ogImage: input.ogImageUrl || undefined,
    sliderImages: filteredSliderImages.length ? filteredSliderImages : undefined,
    coverSliderImages: cleanedCoverSliderImages.length ? cleanedCoverSliderImages : undefined,
    brideImage: input.brideImageUrl || undefined,
    groomImage: input.groomImageUrl || undefined,
    logoImage: input.logoImageUrl || undefined,
    fgLogoImage: input.fgLogoImageUrl || undefined,
    closingImage: input.closingImageUrl || undefined,
    eventImage: input.eventImageUrl || undefined,
    rsvpImage: input.rsvpImageUrl || undefined,
    countdownImage: input.countdownImageUrl || undefined
  };

  Object.keys(assets).forEach((key) => {
    if (!assets[key as keyof typeof assets]) delete assets[key as keyof typeof assets];
  });

  if (Object.keys(assets).length) {
    themeConfig.assets = assets;
  } else {
    delete themeConfig.assets;
  }

  const content = {
    ...(themeConfig.content || {}),
    instagramUrl: input.instagramUrl || undefined,
    groomInstagramUrl: input.groomInstagramUrl || undefined,
    brideInstagramUrl: input.brideInstagramUrl || undefined,
    groomFatherName: input.groomFatherName || undefined,
    groomMotherName: input.groomMotherName || undefined,
    groomChildNumber: input.groomChildNumber || undefined,
    groomAddress: input.groomAddress || undefined,
    brideFatherName: input.brideFatherName || undefined,
    brideMotherName: input.brideMotherName || undefined,
    brideChildNumber: input.brideChildNumber || undefined,
    brideAddress: input.brideAddress || undefined,
    parentDeceasedStyle: input.parentDeceasedStyle === 'cross' ? ('cross' as const) : undefined,
    galleryVideoUrls: input.galleryVideoUrls?.length ? input.galleryVideoUrls : undefined,
    giftDescription: input.giftDescription || undefined,
    rsvpDescription: input.rsvpDescription || undefined,
    rsvpMaxGuests: input.rsvpMaxGuests ?? undefined,
    closingMessage: input.thankYouMessage || undefined,
    heroEyebrow: input.heroEyebrow || undefined,
    verse: input.introVerse || undefined,
    verseSource: input.introVerseSource || undefined,
    secondVerse: input.introVerseSecondary || undefined,
    secondVerseSource: input.introVerseSecondarySource || undefined,
    waTemplateReligion:
      input.waTemplateReligion && input.waTemplateReligion !== 'auto'
        ? input.waTemplateReligion
        : undefined,
    fgLogoLabel: (input.fgLogoImageUrl || input.fgLogoLinkUrl) ? (input.fgLogoLabel || undefined) : undefined,
    fgLogoLinkUrl: (input.fgLogoImageUrl || input.fgLogoLinkUrl) ? (input.fgLogoLinkUrl || undefined) : undefined,
    fgLogoColorMode: input.fgLogoImageUrl ? input.fgLogoColorMode : undefined,
    eventALabel: (input.eventSessionLabels?.[0] || input.eventALabel || '').trim() || undefined,
    eventBLabel: (input.eventSessionLabels?.[1] || input.eventBLabel || '').trim() || undefined,
    sessionLabels: input.eventSessionLabels?.some(Boolean) ? input.eventSessionLabels : undefined,
    sessionQuotas: input.eventSessionQuotas?.some((q) => typeof q === 'number' && q > 0) ? input.eventSessionQuotas : undefined,
    slugAliases: themeConfig.content?.slugAliases || undefined
  };

  Object.keys(content).forEach((key) => {
    if (!content[key as keyof typeof content]) delete content[key as keyof typeof content];
  });

  if (Object.keys(content).length) {
    themeConfig.content = content;
  } else {
    delete themeConfig.content;
  }

  if (input.customCss) {
    themeConfig.customCss = input.customCss;
  } else {
    delete themeConfig.customCss;
  }

  return themeConfig;
}

function buildSections(baseSections: any, input: InvitationFormInput): SectionToggles {
  const defaults: SectionToggles = {
    hero: true,
    countdown: true,
    coupleInfo: true,
    eventDetails: true,
    story: true,
    gallery: true,
    rsvp: true,
    wishes: true,
    gift: true,
    music: true,
    share: true,
    video: true,
    heroVideoEnabled: false,
    coverSlideshowEnabled: false,
    livestream: true,
    introAnimation: true,
    hideGuestWithoutTo: false
  };

  return {
    ...defaults,
    ...(baseSections || {}),
    countdown: input.countdownEnabled,
    story: input.storyEnabled,
    gallery: input.galleryEnabled,
    rsvp: input.rsvpEnabled,
    wishes: input.wishesEnabled,
    gift: input.giftEnabled,
    music: input.musicEnabled,
    video: input.videoEnabled,
    heroVideoEnabled: input.heroVideoEnabled,
    coverSlideshowEnabled: input.coverSlideshowEnabled,
    introAnimation: input.introAnimationEnabled,
    hideGuestWithoutTo: input.hideGuestWithoutTo
  };
}

export async function replaceGalleryImages(
  supabase: Awaited<ReturnType<typeof getSupabaseAdmin>>,
  weddingId: string,
  imageUrls: string[]
) {
  const { error: deleteError } = await supabase
    .from('gallery_images')
    .delete()
    .eq('wedding_id', weddingId);

  if (deleteError) throw toDashboardError(deleteError, 'Failed to clear gallery images.');

  if (!imageUrls.length) return;

  const rows = imageUrls.map((imageUrl, index) => ({
    wedding_id: weddingId,
    image_url: imageUrl,
    sort_order: index + 1
  }));

  const { error: insertError } = await supabase
    .from('gallery_images')
    .insert(rows);

  if (insertError) throw toDashboardError(insertError, 'Failed to save gallery images.');
}

export async function replaceWeddingEvents(
  supabase: Awaited<ReturnType<typeof getSupabaseAdmin>>,
  weddingId: string,
  events: InvitationEventInput[]
) {
  const { error: deleteError } = await supabase
    .from('wedding_events')
    .delete()
    .eq('wedding_id', weddingId);

  if (deleteError) throw toDashboardError(deleteError, 'Failed to clear wedding events.');

  const rows = events.map((event, index) => ({
    wedding_id: weddingId,
    event_name: event.name,
    event_date: event.date,
    start_time: event.startTime || '',
    end_time: event.endTime || 'Selesai',
    venue_name: event.venueName,
    venue_address: event.venueAddress,
    maps_url: event.mapsUrl,
    sort_order: index + 1
  }));

  const { error: insertError } = await supabase
    .from('wedding_events')
    .insert(rows);

  if (insertError) throw toDashboardError(insertError, 'Failed to save wedding events.');
}

export async function replaceGiftAccounts(
  supabase: Awaited<ReturnType<typeof getSupabaseAdmin>>,
  weddingId: string,
  gifts: InvitationGiftInput[]
) {
  const { error: deleteError } = await supabase
    .from('gift_accounts')
    .delete()
    .eq('wedding_id', weddingId);

  if (deleteError) throw toDashboardError(deleteError, 'Failed to clear gift accounts.');

  if (!gifts.length) return;

  const rows = gifts.map((gift, index) => ({
    wedding_id: weddingId,
    bank_name: gift.bankName || (gift.qrisUrl ? 'QRIS' : ''),
    account_number: gift.accountNumber || '',
    account_name: gift.accountName || '',
    qris_url: gift.qrisUrl || null,
    sort_order: index + 1
  }));

  const { error: insertError } = await supabase
    .from('gift_accounts')
    .insert(rows);

  if (insertError) throw toDashboardError(insertError, 'Failed to save gift accounts.');
}

function extractStoragePath(url: string | null | undefined) {
  if (!url) return null;

  try {
    const parsedUrl = new URL(url);
    const marker = `/storage/v1/object/public/${storageBucket}/`;
    const markerIndex = parsedUrl.pathname.indexOf(marker);
    if (markerIndex === -1) return null;

    return decodeURIComponent(parsedUrl.pathname.slice(markerIndex + marker.length));
  } catch {
    return null;
  }
}

function collectThemeConfigMediaUrls(themeConfig: any): string[] {
  const assets = themeConfig?.assets || {};
  const sliderUrls = Array.isArray(assets.sliderImages) ? assets.sliderImages : [];
  const coverSliderUrls = Array.isArray(assets.coverSliderImages) ? assets.coverSliderImages : [];
  return [
    assets.coverImage,
    assets.heroImage,
    assets.ogImage,
    assets.brideImage,
    assets.groomImage,
    assets.logoImage,
    assets.fgLogoImage,
    assets.closingImage,
    assets.eventImage,
    assets.rsvpImage,
    assets.countdownImage,
    assets.heroVideo,
    ...sliderUrls,
    ...coverSliderUrls
  ].filter((url): url is string => typeof url === 'string' && url.trim() !== '');
}

async function collectWeddingMediaRefs(
  supabase: Awaited<ReturnType<typeof getSupabaseAdmin>>,
  weddingId: string,
  runtimeEnv?: RuntimeEnv
) {
  const [weddingRes, settingsRes, galleryRes, giftsRes] = await Promise.all([
    supabase
      .from('weddings')
      .select('music_url')
      .eq('id', weddingId)
      .maybeSingle(),
    supabase
      .from('invitation_settings')
      .select('theme_config')
      .eq('wedding_id', weddingId)
      .maybeSingle(),
    supabase
      .from('gallery_images')
      .select('image_url')
      .eq('wedding_id', weddingId),
    supabase
      .from('gift_accounts')
      .select('qris_url')
      .eq('wedding_id', weddingId)
  ]);

  if (weddingRes.error) throw toDashboardError(weddingRes.error, 'Failed to load wedding media for deletion.');
  if (settingsRes.error) throw toDashboardError(settingsRes.error, 'Failed to load image settings for deletion.');
  if (galleryRes.error) throw toDashboardError(galleryRes.error, 'Failed to load gallery images for deletion.');
  if (giftsRes.error) throw toDashboardError(giftsRes.error, 'Failed to load gift images for deletion.');

  const musicUrl = (weddingRes.data as any)?.music_url as string | null | undefined;
  const themeConfig = (settingsRes.data as any)?.theme_config;
  const galleryUrls = ((galleryRes.data || []) as any[]).map((image) => image.image_url);
  const giftUrls = ((giftsRes.data || []) as any[]).map((gift) => gift.qris_url);

  const rawUrls = [
    ...(musicUrl ? [musicUrl] : []),
    ...collectThemeConfigMediaUrls(themeConfig),
    ...galleryUrls,
    ...giftUrls
  ].filter((url): url is string => typeof url === 'string' && url.trim() !== '');

  const supabasePaths = Array.from(
    new Set(rawUrls.map(extractStoragePath).filter(Boolean) as string[])
  );
  const r2Keys = Array.from(
    new Set(rawUrls.map((url) => extractR2Key(url, runtimeEnv)).filter(Boolean) as string[])
  );

  return { rawUrls: new Set(rawUrls.map((u) => u.trim())), supabasePaths, r2Keys };
}

async function collectReferencedStoragePaths(
  supabase: Awaited<ReturnType<typeof getSupabaseAdmin>>,
  excludeWeddingId: string,
  runtimeEnv?: RuntimeEnv
) {
  const [weddingsRes, settingsRes, galleryRes, giftsRes] = await Promise.all([
    supabase
      .from('weddings')
      .select('id, music_url')
      .neq('id', excludeWeddingId)
      .not('music_url', 'is', null),
    supabase
      .from('invitation_settings')
      .select('wedding_id, theme_config')
      .neq('wedding_id', excludeWeddingId),
    supabase
      .from('gallery_images')
      .select('wedding_id, image_url')
      .neq('wedding_id', excludeWeddingId),
    supabase
      .from('gift_accounts')
      .select('wedding_id, qris_url')
      .neq('wedding_id', excludeWeddingId)
      .not('qris_url', 'is', null)
  ]);

  if (weddingsRes.error) throw toDashboardError(weddingsRes.error, 'Failed to check shared music media.');
  if (settingsRes.error) throw toDashboardError(settingsRes.error, 'Failed to check shared image settings.');
  if (galleryRes.error) throw toDashboardError(galleryRes.error, 'Failed to check shared gallery images.');
  if (giftsRes.error) throw toDashboardError(giftsRes.error, 'Failed to check shared gift images.');

  const allUrls = [
    ...((weddingsRes.data || []) as any[]).map((w) => w.music_url),
    ...((settingsRes.data || []) as any[]).flatMap((settings) => collectThemeConfigMediaUrls(settings.theme_config)),
    ...((galleryRes.data || []) as any[]).map((image) => image.image_url),
    ...((giftsRes.data || []) as any[]).map((gift) => gift.qris_url)
  ].filter((url): url is string => typeof url === 'string' && url.trim() !== '');

  return {
    supabasePaths: new Set(allUrls.map(extractStoragePath).filter(Boolean) as string[]),
    r2Keys: new Set(allUrls.map((url) => extractR2Key(url, runtimeEnv)).filter(Boolean) as string[])
  };
}

async function deleteUnsharedStorageImages(
  supabase: Awaited<ReturnType<typeof getSupabaseAdmin>>,
  weddingId: string,
  runtimeEnv?: RuntimeEnv
) {
  const source = await collectWeddingMediaRefs(supabase, weddingId, runtimeEnv);
  if (!source.supabasePaths.length && !source.r2Keys.length) return;

  const referenced = await collectReferencedStoragePaths(supabase, weddingId, runtimeEnv);
  const removableSupa = source.supabasePaths.filter(
    (path) => !path.startsWith('fg-partners/') && !referenced.supabasePaths.has(path)
  );
  if (removableSupa.length) {
    const { error } = await supabase
      .storage
      .from(storageBucket)
      .remove(removableSupa);

    if (error) throw toDashboardError(error, 'Failed to delete invitation images from storage.');
  }

  const removableR2 = source.r2Keys.filter(
    (key) => !key.startsWith('fg-partners/') && !key.startsWith('common/') && !referenced.r2Keys.has(key)
  );
  if (removableR2.length && isR2StorageConfigured(runtimeEnv)) {
    const results = await Promise.allSettled(
      removableR2.map((key) => deleteFromR2(key, runtimeEnv))
    );
    results.forEach((res, idx) => {
      if (res.status === 'rejected') {
        console.warn(`[R2 Delete] Non-fatal cleanup error for ${removableR2[idx]}:`, res.reason);
      }
    });
  }
}

async function saveInvitationSettingsSafe(
  supabase: Awaited<ReturnType<typeof getSupabaseAdmin>>,
  mode: 'insert' | 'update',
  weddingId: string,
  payload: Record<string, any>
) {
  const exec = (data: Record<string, any>) =>
    mode === 'insert'
      ? supabase.from('invitation_settings').insert({ wedding_id: weddingId, ...data })
      : supabase.from('invitation_settings').update(data).eq('wedding_id', weddingId);

  let { error } = await exec(payload);
  if (error && isMissingColumnError(error, ['double_event_enabled', 'private_guest_only'])) {
    if (payload.double_event_enabled || payload.private_guest_only) {
      throw new Error(
        'Kolom double_event_enabled / private_guest_only belum ada di Supabase. Jalankan db/migrations/20261201_double_event_and_private_guests.sql terlebih dahulu.'
      );
    }
    const { double_event_enabled: _d, private_guest_only: _p, ...legacyPayload } = payload;
    ({ error } = await exec(legacyPayload));
  }
  return error;
}

const ACQUISITION_WEDDING_COLUMNS = [
  'acquisition_channel',
  'acquisition_platform',
  'fg_partner_id',
  'fg_commission',
  'acquisition_campaign'
];

async function resolveAcquisitionForSave(
  input: InvitationFormInput,
  runtimeEnv?: RuntimeEnv
): Promise<InvitationFormInput> {
  let fgPartnerId = input.fgPartnerId || null;

  if (input.acquisitionChannel === 'fg' && !fgPartnerId && input.fgPartnerNewName?.trim()) {
    const partner = await findOrCreateFgPartner({
      name: input.fgPartnerNewName,
      instagramUrl: input.fgLogoLinkUrl || null,
      logoUrl: input.fgLogoImageUrl || null,
      logoColorMode: input.fgLogoColorMode,
      defaultLabel: input.fgLogoLabel || null,
      runtimeEnv
    });
    fgPartnerId = partner.id;
  }

  const normalized = normalizeAcquisitionData({
    channel: input.acquisitionChannel,
    platform: input.acquisitionPlatform,
    fgPartnerId,
    fgCommission: input.fgCommission,
    campaign: input.acquisitionCampaign
  });

  let nextInput: InvitationFormInput = {
    ...input,
    acquisitionChannel: normalized.acquisitionChannel,
    acquisitionPlatform: normalized.acquisitionPlatform,
    fgPartnerId: normalized.fgPartnerId,
    fgCommission: normalized.fgCommission,
    acquisitionCampaign: normalized.acquisitionCampaign
  };

  if (normalized.acquisitionChannel === 'fg' && normalized.fgPartnerId) {
    const partner = await getFgPartnerById(normalized.fgPartnerId, runtimeEnv);
    if (partner) {
      const wantIg = input.applyFgInstagramCredit !== false;
      const wantLogo = Boolean(input.applyFgPartnerLogo);
      const hadCustomLogoUrl = Boolean(nextInput.fgLogoImageUrl);
      nextInput = {
        ...nextInput,
        fgLogoLinkUrl: wantIg ? (nextInput.fgLogoLinkUrl || partner.instagram_url || null) : nextInput.fgLogoLinkUrl,
        fgLogoLabel: (wantIg || wantLogo) ? (nextInput.fgLogoLabel || partner.default_label || null) : nextInput.fgLogoLabel,
        fgLogoImageUrl: wantLogo ? (nextInput.fgLogoImageUrl || partner.logo_url || null) : nextInput.fgLogoImageUrl,
        fgLogoColorMode: wantLogo && !hadCustomLogoUrl && partner.logo_color_mode === 'white'
          ? 'white'
          : nextInput.fgLogoColorMode
      };
    }
  }

  return nextInput;
}

function buildAcquisitionWeddingColumns(input: InvitationFormInput) {
  return {
    acquisition_channel: input.acquisitionChannel ?? null,
    acquisition_platform: input.acquisitionPlatform ?? null,
    fg_partner_id: input.fgPartnerId ?? null,
    fg_commission: input.fgCommission ?? 0,
    acquisition_campaign: input.acquisitionCampaign ?? null
  };
}

export async function createInvitation(input: InvitationFormInput, runtimeEnv?: RuntimeEnv) {
  validateInvitationForm(input);
  const supabase = await getSupabaseAdmin(runtimeEnv);
  const uploadedInput = await resolveUploadedImages(supabase, input, runtimeEnv);
  const resolvedInput = await resolveAcquisitionForSave(uploadedInput, runtimeEnv);

  if (!isSupabaseFallbackAllowed(runtimeEnv)) {
    const supaUrl = findSupabaseStorageUrl({
      musicUrl: resolvedInput.musicUrl,
      heroImageUrl: resolvedInput.heroImageUrl,
      ogImageUrl: resolvedInput.ogImageUrl,
      brideImageUrl: resolvedInput.brideImageUrl,
      groomImageUrl: resolvedInput.groomImageUrl,
      logoImageUrl: resolvedInput.logoImageUrl,
      fgLogoImageUrl: resolvedInput.fgLogoImageUrl,
      closingImageUrl: resolvedInput.closingImageUrl,
      eventImageUrl: resolvedInput.eventImageUrl,
      rsvpImageUrl: resolvedInput.rsvpImageUrl,
      countdownImageUrl: resolvedInput.countdownImageUrl,
      sliderImageUrls: resolvedInput.sliderImageUrls,
      coverSliderImageUrls: resolvedInput.coverSliderImageUrls,
      galleryImageUrls: resolvedInput.galleryImageUrls,
      gifts: resolvedInput.gifts
    });
    if (supaUrl) {
      throw new Error(`Supabase Storage URLs are disallowed for new invitations (${supaUrl}). Upload media to Cloudflare R2 (media.senadda.id).`);
    }
  }

  const weddingInsertData: any = {
    slug: resolvedInput.slug,
    bride_name: resolvedInput.brideName,
    groom_name: resolvedInput.groomName,
    bride_full_name: resolvedInput.brideFullName,
    groom_full_name: resolvedInput.groomFullName,
    wedding_date: resolvedInput.weddingDate,
    venue_name: resolvedInput.venueName,
    venue_address: resolvedInput.venueAddress,
    maps_url: resolvedInput.mapsUrl,
    story: resolvedInput.story,
    music_url: resolvedInput.musicUrl,
    template: resolvedInput.template,
    status: resolvedInput.status,
    purchase_price: resolvedInput.purchasePrice !== null ? Math.round(resolvedInput.purchasePrice) : null,
    ...buildAcquisitionWeddingColumns(resolvedInput)
  };

  if (resolvedInput.clientPassword && resolvedInput.clientPassword.trim() !== '') {
    const { hashPasswordSHA256 } = await import('../utils/security');
    weddingInsertData.client_password_hash = await hashPasswordSHA256(resolvedInput.clientPassword);
  }

  let { data: wedding, error: weddingError } = await supabase
    .from('weddings')
    .insert(weddingInsertData)
    .select('id, slug')
    .single();

  if (weddingError && isMissingColumnError(weddingError, ACQUISITION_WEDDING_COLUMNS)) {
    if (resolvedInput.acquisitionChannel) {
      throw new Error(
        'Kolom acquisition pada tabel weddings belum ada di Supabase. Jalankan db/migrations/20261206_acquisition_tracking_and_ad_spends.sql di Supabase SQL Editor terlebih dahulu.'
      );
    }
    const {
      acquisition_channel: _ac,
      acquisition_platform: _ap,
      fg_partner_id: _fp,
      fg_commission: _fc,
      acquisition_campaign: _camp,
      ...legacyInsertData
    } = weddingInsertData;
    ({ data: wedding, error: weddingError } = await supabase
      .from('weddings')
      .insert(legacyInsertData)
      .select('id, slug')
      .single());
  }

  if (weddingError || !wedding) throw toDashboardError(weddingError, 'Failed to create wedding.');

  const defaultWaTemplates = buildDefaultWaTemplates({
    religion: resolvedInput.waTemplateReligion,
    template: resolvedInput.template,
    verse: resolvedInput.introVerse,
    verseSource: resolvedInput.introVerseSource,
    secondVerse: resolvedInput.introVerseSecondary,
    secondVerseSource: resolvedInput.introVerseSecondarySource,
    events: resolvedInput.events
  });

  const settingsError = await saveInvitationSettingsSafe(supabase, 'insert', wedding.id, {
    rsvp_enabled: resolvedInput.rsvpEnabled,
    music_enabled: resolvedInput.musicEnabled,
    countdown_enabled: resolvedInput.countdownEnabled,
    gallery_enabled: resolvedInput.galleryEnabled,
    wishes_enabled: resolvedInput.wishesEnabled,
    gift_enabled: resolvedInput.giftEnabled,
    view_counter_enabled: resolvedInput.viewCounterEnabled,
    maintenance_mode: resolvedInput.maintenanceMode,
    password_protection_enabled: resolvedInput.passwordProtectionEnabled,
    access_password: resolvedInput.accessPassword,
    double_event_enabled: resolvedInput.doubleEventEnabled,
    private_guest_only: resolvedInput.privateGuestOnly,
    expiration_date: resolvedInput.expirationDate,
    sections: buildSections(null, resolvedInput),
    theme_config: buildThemeConfig(null, resolvedInput),
    wa_templates: defaultWaTemplates
  });

  if (settingsError) throw toDashboardError(settingsError, 'Failed to create invitation settings.');
  await replaceWeddingEvents(supabase, wedding.id, resolvedInput.events);
  await replaceGalleryImages(supabase, wedding.id, resolvedInput.galleryImageUrls);
  await replaceGiftAccounts(supabase, wedding.id, resolvedInput.gifts);

  await captureRevisionSnapshot(wedding.id, {
    title: 'Revision #1 (Initial Creation)',
    createdBy: 'admin',
    changesSummary: ['Initial invitation creation']
  });

  await logActivity({
    wedding_id: wedding.id,
    slug: wedding.slug,
    actor_type: 'admin',
    action: 'invitation.create',
    description: `New invitation '${wedding.slug}' (${resolvedInput.brideName} & ${resolvedInput.groomName}) successfully created.`
  }, runtimeEnv);

  return wedding.slug as string;
}

export async function updateInvitation(weddingId: string, input: InvitationFormInput, revisionNote?: string, runtimeEnv?: RuntimeEnv) {
  validateInvitationForm(input);
  const supabase = await getSupabaseAdmin(runtimeEnv);
  const existingMedia = !isSupabaseFallbackAllowed(runtimeEnv)
    ? await collectWeddingMediaRefs(supabase, weddingId, runtimeEnv)
    : null;
  const uploadedInput = await resolveUploadedImages(supabase, input, runtimeEnv);
  const resolvedInput = await resolveAcquisitionForSave(uploadedInput, runtimeEnv);

  if (existingMedia) {
    const supaUrl = findSupabaseStorageUrl(
      {
        musicUrl: resolvedInput.musicUrl,
        heroVideoUrl: resolvedInput.heroVideoUrl,
        heroImageUrl: resolvedInput.heroImageUrl,
        ogImageUrl: resolvedInput.ogImageUrl,
        brideImageUrl: resolvedInput.brideImageUrl,
        groomImageUrl: resolvedInput.groomImageUrl,
        logoImageUrl: resolvedInput.logoImageUrl,
        fgLogoImageUrl: resolvedInput.fgLogoImageUrl,
        closingImageUrl: resolvedInput.closingImageUrl,
        eventImageUrl: resolvedInput.eventImageUrl,
        rsvpImageUrl: resolvedInput.rsvpImageUrl,
        countdownImageUrl: resolvedInput.countdownImageUrl,
        sliderImageUrls: resolvedInput.sliderImageUrls,
        coverSliderImageUrls: resolvedInput.coverSliderImageUrls,
        galleryImageUrls: resolvedInput.galleryImageUrls,
        gifts: resolvedInput.gifts
      },
      existingMedia.rawUrls
    );
    if (supaUrl) {
      throw new Error(`New Supabase Storage URLs are disallowed (${supaUrl}). Upload media to Cloudflare R2 (media.senadda.id).`);
    }
  }

  const weddingUpdateData: any = {
    slug: resolvedInput.slug,
    bride_name: resolvedInput.brideName,
    groom_name: resolvedInput.groomName,
    bride_full_name: resolvedInput.brideFullName,
    groom_full_name: resolvedInput.groomFullName,
    wedding_date: resolvedInput.weddingDate,
    venue_name: resolvedInput.venueName,
    venue_address: resolvedInput.venueAddress,
    maps_url: resolvedInput.mapsUrl,
    story: resolvedInput.story,
    music_url: resolvedInput.musicUrl,
    template: resolvedInput.template,
    status: resolvedInput.status,
    purchase_price: resolvedInput.purchasePrice !== null ? Math.round(resolvedInput.purchasePrice) : null,
    ...buildAcquisitionWeddingColumns(resolvedInput)
  };

  if (resolvedInput.clientPassword && resolvedInput.clientPassword.trim() !== '') {
    const { hashPasswordSHA256 } = await import('../utils/security');
    weddingUpdateData.client_password_hash = await hashPasswordSHA256(resolvedInput.clientPassword);
  }

  let { error: weddingError } = await supabase
    .from('weddings')
    .update(weddingUpdateData)
    .eq('id', weddingId);

  if (weddingError && isMissingColumnError(weddingError, ACQUISITION_WEDDING_COLUMNS)) {
    if (resolvedInput.acquisitionChannel) {
      throw new Error(
        'Kolom acquisition pada tabel weddings belum ada di Supabase. Jalankan db/migrations/20261206_acquisition_tracking_and_ad_spends.sql di Supabase SQL Editor terlebih dahulu.'
      );
    }
    const {
      acquisition_channel: _ac,
      acquisition_platform: _ap,
      fg_partner_id: _fp,
      fg_commission: _fc,
      acquisition_campaign: _camp,
      ...legacyUpdateData
    } = weddingUpdateData;
    ({ error: weddingError } = await supabase
      .from('weddings')
      .update(legacyUpdateData)
      .eq('id', weddingId));
  }

  if (weddingError) throw toDashboardError(weddingError, 'Failed to update wedding.');

  const { data: currentSettings, error: currentSettingsError } = await supabase
    .from('invitation_settings')
    .select('theme_config, sections, wa_templates')
    .eq('wedding_id', weddingId)
    .maybeSingle();

  if (currentSettingsError) {
    throw toDashboardError(currentSettingsError, 'Failed to load current invitation settings.');
  }

  const existingWaTemplates = (currentSettings as any)?.wa_templates;
  const waPresetContext = {
    religion: resolvedInput.waTemplateReligion,
    template: resolvedInput.template,
    verse: resolvedInput.introVerse,
    verseSource: resolvedInput.introVerseSource,
    secondVerse: resolvedInput.introVerseSecondary,
    secondVerseSource: resolvedInput.introVerseSecondarySource,
    events: resolvedInput.events
  };
  const nextWaTemplates = resolvedInput.applyWaTemplatePreset
    ? buildDefaultWaTemplates(waPresetContext)
    : (!hasCustomWaTemplates(existingWaTemplates)
        ? resolveWaTemplates(existingWaTemplates, waPresetContext)
        : undefined);

  const settingsError = await saveInvitationSettingsSafe(supabase, 'update', weddingId, {
    rsvp_enabled: resolvedInput.rsvpEnabled,
    music_enabled: resolvedInput.musicEnabled,
    countdown_enabled: resolvedInput.countdownEnabled,
    gallery_enabled: resolvedInput.galleryEnabled,
    wishes_enabled: resolvedInput.wishesEnabled,
    gift_enabled: resolvedInput.giftEnabled,
    view_counter_enabled: resolvedInput.viewCounterEnabled,
    maintenance_mode: resolvedInput.maintenanceMode,
    password_protection_enabled: resolvedInput.passwordProtectionEnabled,
    access_password: resolvedInput.accessPassword,
    double_event_enabled: resolvedInput.doubleEventEnabled,
    private_guest_only: resolvedInput.privateGuestOnly,
    expiration_date: resolvedInput.expirationDate,
    sections: buildSections((currentSettings as any)?.sections, resolvedInput),
    theme_config: buildThemeConfig((currentSettings as any)?.theme_config, resolvedInput),
    ...(nextWaTemplates ? { wa_templates: nextWaTemplates } : {})
  });

  if (settingsError) throw toDashboardError(settingsError, 'Failed to update invitation settings.');
  await replaceWeddingEvents(supabase, weddingId, resolvedInput.events);
  await replaceGalleryImages(supabase, weddingId, resolvedInput.galleryImageUrls);
  await replaceGiftAccounts(supabase, weddingId, resolvedInput.gifts);

  await captureRevisionSnapshot(weddingId, {
    note: revisionNote || undefined,
    createdBy: 'admin'
  });

  await logActivity({
    wedding_id: weddingId,
    slug: resolvedInput.slug,
    actor_type: 'admin',
    action: 'invitation.update',
    description: `Invitation '${resolvedInput.slug}' updated.` + (revisionNote ? ` Note: "${revisionNote}"` : '')
  }, runtimeEnv);

  return resolvedInput.slug;
}

export async function softDeleteInvitation(weddingId: string, runtimeEnv?: RuntimeEnv) {
  const supabase = await getSupabaseAdmin(runtimeEnv);

  const { data: wedding } = await supabase.from('weddings').select('slug').eq('id', weddingId).maybeSingle();

  const { error } = await supabase
    .from('weddings')
    .update({
      deleted_at: new Date().toISOString(),
      deleted_by: 'dashboard'
    })
    .eq('id', weddingId);

  if (error) throw toDashboardError(error, 'Failed to soft delete invitation.');

  await logActivity({
    wedding_id: weddingId,
    slug: wedding?.slug || null,
    actor_type: 'admin',
    action: 'invitation.soft_delete',
    description: `Invitation '${wedding?.slug || weddingId}' moved to trash (soft deleted).`
  }, runtimeEnv);
}

export async function restoreInvitation(weddingId: string, runtimeEnv?: RuntimeEnv) {
  const supabase = await getSupabaseAdmin(runtimeEnv);

  const { data: wedding } = await supabase.from('weddings').select('slug').eq('id', weddingId).maybeSingle();

  const { error } = await supabase
    .from('weddings')
    .update({
      deleted_at: null,
      deleted_by: null
    })
    .eq('id', weddingId);

  if (error) throw toDashboardError(error, 'Failed to restore invitation.');

  await logActivity({
    wedding_id: weddingId,
    slug: wedding?.slug || null,
    actor_type: 'admin',
    action: 'invitation.restore',
    description: `Invitation '${wedding?.slug || weddingId}' restored from trash.`
  }, runtimeEnv);
}

export async function permanentlyDeleteInvitation(weddingId: string, runtimeEnv?: RuntimeEnv) {
  const supabase = await getSupabaseAdmin(runtimeEnv);

  const { data: wedding } = await supabase.from('weddings').select('slug').eq('id', weddingId).maybeSingle();
  const slug = wedding?.slug || weddingId;

  await deleteUnsharedStorageImages(supabase, weddingId, runtimeEnv);

  const { error } = await supabase
    .from('weddings')
    .delete()
    .eq('id', weddingId);

  if (error) throw toDashboardError(error, 'Failed to permanently delete invitation.');

  await logActivity({
    wedding_id: null,
    slug: slug,
    actor_type: 'admin',
    action: 'invitation.permanent_delete',
    description: `Invitation '${slug}' permanently deleted along with unshared storage assets.`
  }, runtimeEnv);
}

async function buildDuplicateSlug(supabase: Awaited<ReturnType<typeof getSupabaseAdmin>>, sourceSlug: string) {
  const baseSlug = `${sourceSlug}-copy`;

  for (let index = 1; index <= 100; index += 1) {
    const candidate = index === 1 ? baseSlug : `${baseSlug}-${index}`;
    const { data, error } = await supabase
      .from('weddings')
      .select('id')
      .eq('slug', candidate)
      .maybeSingle();

    if (error) throw toDashboardError(error, 'Failed to check duplicate slug.');
    if (!data) return candidate;
  }

  throw new Error('Could not generate a unique duplicate slug.');
}

export async function duplicateInvitation(weddingId: string, runtimeEnv?: RuntimeEnv) {
  const supabase = await getSupabaseAdmin(runtimeEnv);

  const { data: wedding, error: weddingError } = await supabase
    .from('weddings')
    .select('*')
    .eq('id', weddingId)
    .is('deleted_at', null)
    .maybeSingle();

  if (weddingError) throw toDashboardError(weddingError, 'Failed to load source invitation.');
  if (!wedding) throw new Error('Source invitation was not found.');

  const newSlug = await buildDuplicateSlug(supabase, wedding.slug);

  let { data: duplicatedWedding, error: insertWeddingError } = await supabase
    .from('weddings')
    .insert({
      slug: newSlug,
      bride_name: wedding.bride_name,
      groom_name: wedding.groom_name,
      bride_full_name: wedding.bride_full_name,
      groom_full_name: wedding.groom_full_name,
      wedding_date: wedding.wedding_date,
      venue_name: wedding.venue_name,
      venue_address: wedding.venue_address,
      maps_url: wedding.maps_url,
      story: wedding.story || [],
      music_url: wedding.music_url,
      template: wedding.template,
      status: 'draft',
      purchase_price: null,
      acquisition_channel: null,
      acquisition_platform: null,
      fg_partner_id: null,
      fg_commission: 0,
      acquisition_campaign: null
    })
    .select('id, slug')
    .single();

  if (insertWeddingError && isMissingColumnError(insertWeddingError, ACQUISITION_WEDDING_COLUMNS)) {
    ({ data: duplicatedWedding, error: insertWeddingError } = await supabase
      .from('weddings')
      .insert({
        slug: newSlug,
        bride_name: wedding.bride_name,
        groom_name: wedding.groom_name,
        bride_full_name: wedding.bride_full_name,
        groom_full_name: wedding.groom_full_name,
        wedding_date: wedding.wedding_date,
        venue_name: wedding.venue_name,
        venue_address: wedding.venue_address,
        maps_url: wedding.maps_url,
        story: wedding.story || [],
        music_url: wedding.music_url,
        template: wedding.template,
        status: 'draft',
        purchase_price: null
      })
      .select('id, slug')
      .single());
  }

  if (insertWeddingError || !duplicatedWedding) {
    throw toDashboardError(insertWeddingError, 'Failed to insert duplicated wedding.');
  }

  const [settingsRes, eventsRes, galleryRes, giftsRes] = await Promise.all([
    supabase
      .from('invitation_settings')
      .select('*')
      .eq('wedding_id', weddingId)
      .maybeSingle(),
    supabase
      .from('wedding_events')
      .select('*')
      .eq('wedding_id', weddingId)
      .order('sort_order', { ascending: true }),
    supabase
      .from('gallery_images')
      .select('*')
      .eq('wedding_id', weddingId)
      .order('sort_order', { ascending: true }),
    supabase
      .from('gift_accounts')
      .select('*')
      .eq('wedding_id', weddingId)
      .order('sort_order', { ascending: true })
  ]);

  if (settingsRes.error) throw toDashboardError(settingsRes.error, 'Failed to load source settings.');
  if (eventsRes.error) throw toDashboardError(eventsRes.error, 'Failed to load source events.');
  if (galleryRes.error) throw toDashboardError(galleryRes.error, 'Failed to load source gallery.');
  if (giftsRes.error) throw toDashboardError(giftsRes.error, 'Failed to load source gift accounts.');

  const settings = settingsRes.data as any;
  if (settings) {
    const error = await saveInvitationSettingsSafe(supabase, 'insert', duplicatedWedding.id, {
      rsvp_enabled: settings.rsvp_enabled,
      music_enabled: settings.music_enabled,
      music_autoplay: settings.music_autoplay,
      countdown_enabled: settings.countdown_enabled,
      gallery_enabled: settings.gallery_enabled,
      wishes_enabled: settings.wishes_enabled,
      gift_enabled: settings.gift_enabled,
      share_enabled: settings.share_enabled,
      view_counter_enabled: settings.view_counter_enabled,
      maintenance_mode: settings.maintenance_mode,
      expiration_date: settings.expiration_date,
      password_protection_enabled: settings.password_protection_enabled,
      access_password: settings.access_password,
      double_event_enabled: Boolean(settings.double_event_enabled),
      private_guest_only: Boolean(settings.private_guest_only),
      sections: settings.sections,
      theme_config: settings.theme_config
    });

    if (error) throw toDashboardError(error, 'Failed to duplicate invitation settings.');
  }

  const events = ((eventsRes.data || []) as any[]).map((event) => ({
    wedding_id: duplicatedWedding.id,
    event_name: event.event_name,
    event_date: event.event_date,
    start_time: event.start_time,
    end_time: event.end_time,
    venue_name: event.venue_name,
    venue_address: event.venue_address,
    maps_url: event.maps_url,
    sort_order: event.sort_order
  }));

  if (events.length) {
    const { error } = await supabase.from('wedding_events').insert(events);
    if (error) throw toDashboardError(error, 'Failed to duplicate events.');
  }

  const gallery = ((galleryRes.data || []) as any[]).map((image) => ({
    wedding_id: duplicatedWedding.id,
    image_url: image.image_url,
    sort_order: image.sort_order
  }));

  if (gallery.length) {
    const { error } = await supabase.from('gallery_images').insert(gallery);
    if (error) throw toDashboardError(error, 'Failed to duplicate gallery.');
  }

  const gifts = ((giftsRes.data || []) as any[]).map((gift) => ({
    wedding_id: duplicatedWedding.id,
    bank_name: gift.bank_name,
    account_number: gift.account_number,
    account_name: gift.account_name,
    qris_url: gift.qris_url,
    sort_order: gift.sort_order
  }));

  if (gifts.length) {
    const { error } = await supabase.from('gift_accounts').insert(gifts);
    if (error) throw toDashboardError(error, 'Failed to duplicate gift accounts.');
  }

  await captureRevisionSnapshot(duplicatedWedding.id, {
    title: `Revision #1 (Duplicated from '${wedding.slug}')`,
    createdBy: 'admin',
    changesSummary: [`Duplicated from template '${wedding.slug}'`]
  });

  await logActivity({
    wedding_id: duplicatedWedding.id,
    slug: duplicatedWedding.slug,
    actor_type: 'admin',
    action: 'invitation.duplicate',
    description: `New invitation '${duplicatedWedding.slug}' created by duplicating '${wedding.slug}'.`
  }, runtimeEnv);

  return duplicatedWedding.slug as string;
}

export async function resetInvitationActivities(weddingId: string, runtimeEnv?: RuntimeEnv): Promise<void> {
  const supabase = await getSupabaseAdmin(runtimeEnv);
  const { data: wedding } = await supabase.from('weddings').select('slug').eq('id', weddingId).maybeSingle();

  const { error: viewsError } = await supabase.from('invitation_views').delete().eq('wedding_id', weddingId);
  if (viewsError) {
    throw toDashboardError(viewsError, 'Failed to reset page views.');
  }

  const { error: eventsError } = await supabase.from('invitation_events').delete().eq('wedding_id', weddingId);
  if (eventsError) {
    if ((eventsError as any).code === '42P01' || eventsError.message?.includes('relation "invitation_events" does not exist')) {
      console.warn('invitation_events table not found. Skipping event reset.');
    } else {
      throw toDashboardError(eventsError, 'Failed to reset guest interaction events.');
    }
  }

  const { error: sentError } = await supabase
    .from('sent_invitations')
    .update({
      opened_at: null,
      last_opened_at: null,
      open_count: 0
    })
    .eq('wedding_id', weddingId);
  if (sentError) {
    console.warn('Notice: Reset sent invitations read receipts skipped:', sentError.message);
  }

  await logActivity({
    wedding_id: weddingId,
    slug: wedding?.slug || null,
    actor_type: 'admin',
    action: 'invitation.reset_activities',
    description: `All visitor views and guest activities for '${wedding?.slug || weddingId}' reset to zero.`
  }, runtimeEnv);
}

export const resetInvitationViews = resetInvitationActivities;

export async function resetInvitationRsvps(weddingId: string, runtimeEnv?: RuntimeEnv): Promise<void> {
  const supabase = await getSupabaseAdmin(runtimeEnv);
  const { data: wedding } = await supabase.from('weddings').select('slug').eq('id', weddingId).maybeSingle();
  const { error } = await supabase.from('rsvps').delete().eq('wedding_id', weddingId);
  if (error) {
    throw toDashboardError(error, 'Failed to reset RSVPs.');
  }

  await logActivity({
    wedding_id: weddingId,
    slug: wedding?.slug || null,
    actor_type: 'admin',
    action: 'invitation.reset_rsvps',
    description: `All RSVP & wishes data for '${wedding?.slug || weddingId}' cleared.`
  }, runtimeEnv);
}

export async function deleteRsvp(id: string, runtimeEnv?: RuntimeEnv): Promise<void> {
  const supabase = await getSupabaseAdmin(runtimeEnv);
  const { data: rsvp } = await supabase.from('rsvps').select('wedding_id, guest_name').eq('id', id).maybeSingle();
  if (!rsvp) return;

  const { error } = await supabase.from('rsvps').delete().eq('id', id);
  if (error) {
    throw toDashboardError(error, 'Failed to delete RSVP.');
  }

  await logActivity({
    wedding_id: rsvp.wedding_id || null,
    actor_type: 'admin',
    action: 'rsvp.delete',
    entity_type: 'rsvp',
    entity_id: id,
    description: `RSVP from guest '${rsvp.guest_name || id}' deleted by admin.`
  }, runtimeEnv);
}
