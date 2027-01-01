import type { Wedding, WeddingEvent, InvitationSettings, SectionToggles } from '../types';

export const buildParentText = (
  roleText: string,
  fatherName: string | undefined | null,
  motherName: string | undefined | null,
  fallbackText: string
): string => {
  const parents = [
    fatherName ? `Bapak ${fatherName}` : '',
    motherName ? `Ibu ${motherName}` : ''
  ].filter(Boolean).join(' & ');

  return parents ? `${roleText} ${parents}` : fallbackText;
};

export const formatChildPrefix = (
  childNumber: string | number | undefined | null,
  defaultRole: 'Putra' | 'Putri' | string,
  customPrefix?: string | null,
  fallback?: string
): string => {
  if (childNumber !== undefined && childNumber !== null && String(childNumber).trim() !== '') {
    let formatted = String(childNumber).trim();
    if (!new RegExp(`^${defaultRole}`, 'i').test(formatted)) {
      formatted = `${defaultRole} ${/^[0-9]+$/.test(formatted) ? 'ke-' + formatted : formatted}`;
    }
    if (!/dari$/i.test(formatted)) {
      formatted = `${formatted} dari`;
    }
    return formatted;
  }
  return customPrefix || fallback || `${defaultRole} dari`;
};

export const buildCoupleLines = (
  prefix: string,
  fatherName: string | undefined | null,
  motherName: string | undefined | null,
  fallbackParents: string | undefined | null,
  address: string | undefined | null
): string[] => {
  const lines: string[] = [];
  if (prefix) lines.push(prefix);

  const cleanParent = (val?: string | null, defaultHonorific?: 'Bapak' | 'Ibu') => {
    if (!val || typeof val !== 'string') return '';
    const trimmed = val.trim();
    if (/^Bapak\s+Mempelai$/i.test(trimmed)) return 'Bapak Mempelai';
    if (/^Ibu\s+Mempelai$/i.test(trimmed)) return 'Ibu Mempelai';
    if (/^Mempelai$/i.test(trimmed)) {
      return defaultHonorific ? `${defaultHonorific} Mempelai` : trimmed;
    }
    return trimmed.replace(/^(?:Bapak|Ibu)\s+/i, '');
  };

  const father = cleanParent(fatherName, 'Bapak');
  const mother = cleanParent(motherName, 'Ibu');

  if (father || mother) {
    if (father) lines.push(father);
    if (mother) lines.push(mother);
  } else if (fallbackParents) {
    const cleaned = fallbackParents
      .replace(/^(Putra dari|Putri dari|Putra|Putri)\s+/i, '')
      .replace(/^dari\s+/i, '');
    const parts = cleaned.split(/\s+(?:&|dan)\s+/i).map((p, idx) => cleanParent(p, idx === 0 ? 'Bapak' : 'Ibu')).filter(Boolean);
    if (parts.length > 0) {
      parts.forEach((p) => lines.push(p));
    } else {
      lines.push(cleanParent(cleaned, 'Bapak') || fallbackParents);
    }
  }

  if (address) lines.push(address);
  return lines;
};

/**
 * Formats a story chapter heading by appending its year/period when not already present in the title.
 */
export const formatStoryHeading = (
  item?: { year?: string | null; title?: string | null } | null
): string => {
  const title = String(item?.title || '').trim();
  const year = String(item?.year || '').trim();
  if (!title) return year;
  if (!year) return title;
  if (title.toLowerCase().includes(year.toLowerCase())) return title;
  return `${title}, ${year}`;
};

export const formatDate = (iso: string): string => new Date(iso).toLocaleDateString('id-ID', {
  weekday: 'long',
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  timeZone: 'Asia/Makassar'
});

export const formatEventDate = (iso: string) => {
  const date = new Date(iso);
  return {
    weekday: date.toLocaleDateString('id-ID', { weekday: 'long', timeZone: 'Asia/Makassar' }),
    date: date.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Makassar' })
  };
};

export const padDatePart = (value: number): string => String(value).padStart(2, '0');

const extractClockTime = (value?: string | null): { hour: number; minute: number; label: string } | null => {
  const match = String(value || '').match(/(\d{1,2})[:.](\d{2})/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return { hour, minute, label: `${padDatePart(hour)}:${padDatePart(minute)}` };
};

export const buildCalendarDate = (dateInput: string, timeInput?: string): string => {
  const date = new Date(dateInput);
  const ymd = isNaN(date.getTime())
    ? String(dateInput || '').slice(0, 10).replace(/[^0-9-]/g, '')
    : date.toLocaleDateString('en-CA', { timeZone: 'Asia/Makassar' });
  const dateCompact = ymd.replace(/-/g, '') || '20261222';
  const parsed = extractClockTime(timeInput);
  const hour = padDatePart(parsed ? parsed.hour : 9);
  const minute = padDatePart(parsed ? parsed.minute : 0);

  return `${dateCompact}T${hour}${minute}00`;
};

export const buildGoogleCalendarUrl = (wedding: Wedding, event: WeddingEvent): string => {
  if (!event || !wedding) return '#';
  const parsedStart = extractClockTime(event.start_time);
  const parsedEnd = extractClockTime(event.end_time);
  const startTime = parsedStart ? parsedStart.label : '09:00';
  const fallbackEndTime = parsedStart
    ? (parsedStart.hour >= 22 ? '23:59' : `${padDatePart(parsedStart.hour + 2)}:${padDatePart(parsedStart.minute)}`)
    : '11:00';
  const endTime = parsedEnd ? parsedEnd.label : fallbackEndTime;
  const location = [event.venue_name, event.venue_address].filter(Boolean).join(', ');
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `Wedding of ${wedding.groom_name} & ${wedding.bride_name}`,
    dates: `${buildCalendarDate(event.event_date, startTime)}/${buildCalendarDate(event.event_date, endTime)}`,
    details: `Wedding invitation for ${wedding.groom_name} and ${wedding.bride_name}.`,
    location,
    ctz: 'Asia/Makassar'
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
};

export const formatWishDate = (isoStr: string): string => new Date(isoStr).toLocaleDateString('id-ID', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Makassar'
});

export const getCompactDate = (iso: string): string => new Date(iso)
  .toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  })
  .replace(/\//g, " . ");

export const getYouTubeId = (url: string | undefined | null): string | null => {
  if (!url) return null;
  const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/;
  const match = url.match(regExp);
  return (match && match[2].length === 11) ? match[2] : null;
};

export const getInstagramUsername = (url: string | undefined | null): string => {
  if (!url || url === '#') return 'Instagram';
  try {
    const urlObj = new URL(url);
    const pathSegments = urlObj.pathname.split('/').filter(Boolean);
    if (pathSegments.length > 0) {
      const username = pathSegments[0];
      return username.startsWith('@') ? username.slice(1) : username;
    }
    return 'Instagram';
  } catch (e) {
    const rawName = url.split('/').filter(Boolean).pop() || '';
    if (!rawName) return 'Instagram';
    return rawName.startsWith('@') ? rawName.slice(1) : rawName;
  }
};

export const generatePaginationItems = (currentPage: number, totalPages: number): (number | string)[] => {
  if (totalPages <= 1) return [1];
  if (totalPages <= 5) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }

  if (currentPage <= 3) {
    return [1, 2, 3, '...', totalPages];
  }

  if (currentPage >= totalPages - 2) {
    return [1, '...', totalPages - 2, totalPages - 1, totalPages];
  }

  return [1, '...', currentPage - 1, currentPage, currentPage + 1, '...', totalPages];
};

export const decodeHtmlEntities = (str: string | undefined | null): string => {
  if (!str) return '';
  let decoded = String(str);
  for (let i = 0; i < 2; i++) {
    const next = decoded
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#x27;|&#39;/g, "'")
      .replace(/&#x2F;/g, '/');
    if (next === decoded) break;
    decoded = next;
  }
  return decoded;
};

/**
 * Detects vector logo URL for Indonesian banks, digital banks, e-wallets, and payment channels.
 * Returns customLogo if explicitly provided, or auto-detects from bankName.
 */
export const getBankLogoUrl = (bankName?: string | null, customLogo?: string | null): string | null => {
  if (customLogo) return customLogo;
  if (!bankName) return null;

  const s = bankName.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!s) return null;

  // Check compound brand names before short acronyms (e.g., "btnsyariah" before "btn").
  if (s.includes('btnsyariah') || (s.includes('btn') && s.includes('syariah'))) return '/images/banks/btn_syariah.svg';
  if (s.includes('blu') || s.includes('bcadigital')) return '/images/banks/blu.svg';
  if (s.includes('jenius')) return '/images/banks/jenius.svg';
  if (s.includes('raya') || s.includes('briagro')) return '/images/banks/raya.svg';
  if (s.includes('cimb')) return '/images/banks/cimb_niaga.svg';
  if (s.includes('danamon')) return '/images/banks/danamon.svg';
  if (s.includes('seabank')) return '/images/banks/seabank.svg';
  if (s.includes('superbank')) return '/images/banks/superbank.svg';
  if (s.includes('linebank') || s.includes('line')) return '/images/banks/linebank.svg';
  if (s.includes('neobank') || s.includes('bnc') || s.includes('neocommerce')) return '/images/banks/neobank.svg';
  if (s.includes('shopee')) return '/images/banks/shopeepay.svg';
  if (s.includes('linkaja')) return '/images/banks/linkaja.svg';
  if (s.includes('gopay') || s.includes('go-pay')) return '/images/banks/gopay.svg';
  if (s.includes('dana')) return '/images/banks/dana.svg';
  if (s.includes('mandiri') || s.includes('livin')) return '/images/banks/mandiri.svg';
  if (s.includes('permata')) return '/images/banks/permata_bank.svg';
  if (s.includes('aladin')) return '/images/banks/aladin.svg';
  if (s.includes('allo')) return '/images/banks/allo.svg';
  if (s.includes('bjb') || s.includes('jabarbanten')) return '/images/banks/bjb.svg';
  if (s.includes('dki')) return '/images/banks/dki.svg';
  if (s.includes('jago') || s.includes('artos')) return '/images/banks/jago.svg';
  if (s.includes('jateng')) return '/images/banks/jateng.svg';
  if (s.includes('jatim')) return '/images/banks/jatim.svg';
  if (s.includes('maspion')) return '/images/banks/maspion.svg';
  if (s.includes('maybank') || s.includes('bii')) return '/images/banks/maybank.svg';
  if (s.includes('mega')) return '/images/banks/mega.svg';
  if (s.includes('muamalat')) return '/images/banks/muamalat.svg';
  if (s.includes('ocbc') || s.includes('nisp')) return '/images/banks/ocbc.svg';
  if (s.includes('panin')) return '/images/banks/panin.svg';
  if (s.includes('saqu')) return '/images/banks/saqu.svg';
  if (s.includes('sinarmas')) return '/images/banks/sinarmas.svg';
  if (s.includes('paypal')) return '/images/banks/paypal.svg';
  if (s.includes('wise') || s.includes('transferwise')) return '/images/banks/wise.svg';
  if (s.includes('qris')) return '/images/banks/qris.svg';
  if (s.includes('ovo')) return '/images/banks/ovo.svg';

  if (s.includes('btn')) return '/images/banks/btn.svg';
  if (s.includes('btpn')) return '/images/banks/btpn.svg';
  if (s.includes('bca') || s.includes('centralasia')) return '/images/banks/bca.svg';
  if (s.includes('bri') || s.includes('rakyatindonesia')) return '/images/banks/bri.svg';
  if (s.includes('bni') || s.includes('negaraindonesia')) return '/images/banks/bni.svg';
  if (s.includes('bsi') || s.includes('syariahindonesia')) return '/images/banks/bsi.svg';

  return null;
};

export const cleanMetaText = (value?: string | null): string => {
  if (!value) return '';
  return String(value)
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s+/g, '\n')
    .trim();
};

export const extractCoordinatesFromMapsUrl = (mapsUrl?: string | null): { lat: string; lng: string } | null => {
  if (!mapsUrl) return null;
  let decoded = mapsUrl;
  try {
    decoded = decodeURIComponent(mapsUrl);
  } catch {
    decoded = mapsUrl;
  }

  const qMatch = decoded.match(/(?:[?&](?:q|ll|center)=|@)(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/);
  if (qMatch) {
    return { lat: qMatch[1], lng: qMatch[2] };
  }

  const bangMatch = decoded.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
  if (bangMatch) {
    return { lat: bangMatch[1], lng: bangMatch[2] };
  }

  return null;
};

export const resolveInvitationGeo = (
  wedding?: Partial<Wedding> | null,
  settings?: Partial<InvitationSettings> | null,
  events?: Partial<WeddingEvent>[] | null
) => {
  const themeContent = (settings?.theme_config as any)?.content || {};
  const primaryEvent = events && events.length > 0 ? events[0] : null;

  const venueName = cleanMetaText(wedding?.venue_name || primaryEvent?.venue_name || '');
  const venueAddress = cleanMetaText(
    wedding?.venue_address ||
    primaryEvent?.venue_address ||
    themeContent.groomAddress ||
    themeContent.brideAddress ||
    themeContent.familyAddress ||
    themeContent.participantAddress ||
    ''
  );
  const mapsUrl = wedding?.maps_url || primaryEvent?.maps_url || '';

  let placename = 'Denpasar, Bali';
  if (venueName && venueAddress) {
    placename = venueAddress.toLowerCase().includes(venueName.toLowerCase())
      ? venueAddress
      : `${venueName}, ${venueAddress}`;
  } else if (venueAddress || venueName) {
    placename = venueAddress || venueName;
  }

  const locLower = placename.toLowerCase();
  let region = 'ID-BA';
  if (/\b(jawa timur|kediri|surabaya|malang|sidoarjo|banyuwangi)\b/.test(locLower)) region = 'ID-JI';
  else if (/\b(jakarta)\b/.test(locLower)) region = 'ID-JK';
  else if (/\b(jawa barat|bandung|bogor|bekasi|depok)\b/.test(locLower)) region = 'ID-JB';
  else if (/\b(jawa tengah|semarang|solo|surakarta)\b/.test(locLower)) region = 'ID-JT';
  else if (/\b(yogyakarta|jogja|sleman|bantul)\b/.test(locLower)) region = 'ID-YO';
  else if (/\b(lombok|mataram|ntb)\b/.test(locLower)) region = 'ID-NB';

  const parsedCoords = extractCoordinatesFromMapsUrl(mapsUrl);
  let lat = '-8.670458';
  let lng = '115.212629';

  if (parsedCoords) {
    lat = parsedCoords.lat;
    lng = parsedCoords.lng;
  } else if (/\b(gianyar|blahbatuh|sukawati|ubud|payangan|tampaksiring|tegallalang|beng|samplangan|keramas|belega|bonbiyu|bitera|buruan|kemenuh)\b/.test(locLower)) {
    lat = '-8.5444';
    lng = '115.3255';
  } else if (/\b(bangli|susut|kintamani|tembuku|sulahan|sekardadi|tangkas)\b/.test(locLower)) {
    lat = '-8.4542';
    lng = '115.3549';
  } else if (/\b(klungkung|nusa penida|batukandik|dawan|banjarangkan|besan|getakan)\b/.test(locLower)) {
    lat = '-8.5367';
    lng = '115.4024';
  } else if (/\b(karangasem|bugbug|amlapura|ababi|manggis|rendang|sidemen)\b/.test(locLower)) {
    lat = '-8.4485';
    lng = '115.6127';
  } else if (/\b(negara|jembrana|mendoyo|melaya|pekutatan|berangbang)\b/.test(locLower)) {
    lat = '-8.3563';
    lng = '114.6217';
  } else if (/\b(buleleng|singaraja|sawan|seririt|kubutambahan|sukasada)\b/.test(locLower)) {
    lat = '-8.1120';
    lng = '115.0882';
  } else if (/\b(tabanan|kerambitan|selemadeg|baturiti|marga)\b/.test(locLower)) {
    lat = '-8.5414';
    lng = '115.1253';
  } else if (/\b(badung|kuta|mengwi|abiansemal|petang|jimbaran|canggu|seminyak|nusa dua)\b/.test(locLower)) {
    lat = '-8.5819';
    lng = '115.1771';
  }

  return {
    region,
    placename,
    lat,
    lng,
    position: `${lat};${lng}`,
    icbm: `${lat}, ${lng}`
  };
};

export const resolveInvitationSeo = (options: {
  wedding: Partial<Wedding>;
  settings?: Partial<InvitationSettings> | null;
  events?: Partial<WeddingEvent>[] | null;
  title?: string | null;
  description?: string | null;
  templateClass?: string | null;
}) => {
  const { wedding, settings, events, title: customTitle, description: customDescription, templateClass } = options;
  const themeContent = (settings?.theme_config as any)?.content || {};
  const isMetatah = Boolean(
    wedding?.template?.toLowerCase().includes('metatah') ||
    templateClass?.toLowerCase().includes('metatah')
  );

  const rawDate = wedding?.wedding_date || events?.[0]?.event_date || '';
  const parsedDate = rawDate ? new Date(rawDate) : null;
  const formattedDate = parsedDate && !isNaN(parsedDate.getTime())
    ? formatDate(parsedDate.toISOString())
    : '';

  let defaultTitle = '';
  let defaultDescription = '';
  let label = '';

  if (isMetatah) {
    const ceremonyTitleText = cleanMetaText(themeContent.ceremonyTitle || 'Mepandes / Metatah');
    const rawParticipants: any[] =
      Array.isArray(themeContent.participants) && themeContent.participants.length > 0
        ? themeContent.participants
        : Array.isArray(themeContent.potongGigiMembers) && themeContent.potongGigiMembers.length > 0
          ? themeContent.potongGigiMembers
          : Array.isArray(themeContent.members) && themeContent.members.length > 0
            ? themeContent.members
            : [];

    const nicknames = rawParticipants
      .map((item) => {
        if (typeof item === 'object' && item !== null) {
          return cleanMetaText(item.nickname || item.nickName || item.name || '');
        }
        return cleanMetaText(String(item || ''));
      })
      .filter(Boolean);

    const formattedNicknames = nicknames.length === 0
      ? cleanMetaText(themeContent.participantName || wedding?.groom_name || 'Peserta')
      : nicknames.length === 1
        ? nicknames[0]
        : nicknames.length === 2
          ? `${nicknames[0]} & ${nicknames[1]}`
          : `${nicknames.slice(0, -1).join(', ')} & ${nicknames[nicknames.length - 1]}`;

    const rawTitleMode = String(themeContent.titleMode || themeContent.titleType || '').toLowerCase().trim();
    const explicitCover = cleanMetaText(themeContent.coverTitle || themeContent.coverName || themeContent.title || '');

    let coverTitle = '';
    if (rawTitleMode === 'participants' || rawTitleMode === 'peserta' || Boolean(themeContent.useParticipantsAsTitle)) {
      coverTitle = cleanMetaText(themeContent.participantsTitle) || formattedNicknames;
    } else if (explicitCover) {
      coverTitle = explicitCover;
    } else if (rawTitleMode === 'default' || rawTitleMode === 'ceremony' || rawTitleMode === 'metatah') {
      coverTitle = cleanMetaText(themeContent.defaultTitle || ceremonyTitleText || 'Metatah');
    } else {
      coverTitle = cleanMetaText(themeContent.familyName || themeContent.familyTitle || wedding?.groom_name || 'Keluarga');
    }

    const isTitleRedundant = Boolean(
      coverTitle &&
      ceremonyTitleText &&
      (
        coverTitle.toLowerCase() === ceremonyTitleText.toLowerCase() ||
        ceremonyTitleText.toLowerCase().includes(coverTitle.toLowerCase()) ||
        /^(metatah|mepandes|upacara metatah|upacara mepandes)$/i.test(coverTitle)
      )
    );

    label = isTitleRedundant ? ceremonyTitleText : `${ceremonyTitleText} ${coverTitle}`.trim();
    defaultTitle = isTitleRedundant ? ceremonyTitleText : `${ceremonyTitleText} - ${coverTitle}`;
    defaultDescription = isTitleRedundant
      ? `Undangan ${ceremonyTitleText}.${formattedDate ? `\n${formattedDate}.` : ''}`
      : `Undangan ${ceremonyTitleText} ${coverTitle}.${formattedDate ? `\n${formattedDate}.` : ''}`;
  } else {
    const groomName = cleanMetaText(themeContent.groomNickname || wedding?.groom_name || 'Mempelai Pria');
    const brideName = cleanMetaText(themeContent.brideNickname || wedding?.bride_name || 'Mempelai Wanita');
    label = `${groomName} & ${brideName}`;
    defaultTitle = `The Wedding of ${groomName} & ${brideName}`;
    defaultDescription = `Undangan pernikahan ${groomName} & ${brideName}.${formattedDate ? `\n${formattedDate}.` : ''}`;
  }

  const resolvedTitle = cleanMetaText(customTitle || themeContent.metaTitle || defaultTitle);
  const resolvedDescription = cleanMetaText(customDescription || themeContent.metaDescription || defaultDescription);
  const geo = resolveInvitationGeo(wedding, settings, events);

  return {
    title: resolvedTitle,
    description: resolvedDescription,
    label,
    formattedDate,
    isMetatah,
    geo
  };
};

export type GuestEventGroup = string;

export function normalizeGuestNameKey(name: unknown): string {
  return String(name || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Encodes a guest name for `?to=` links while also percent-encoding trailing-risk
 * punctuation (`! ' ( ) * ~ .`) so WhatsApp auto-linking never clips the end of the URL.
 */
export function encodeGuestQueryValue(name: unknown): string {
  const clean = String(name || '').trim().replace(/\s+/g, ' ');
  return encodeURIComponent(clean).replace(/[!'()*~.]/g, (ch) =>
    `%${ch.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

/**
 * Returns candidate `guest_name_key` values in priority order, including a trailing-dot
 * recovery key in case messaging apps clipped a final period (e.g. `S.E.`).
 */
export function buildGuestLookupKeys(rawGuestName: unknown): string[] {
  const targetKey = normalizeGuestNameKey(rawGuestName);
  if (!targetKey) return [];
  if (targetKey.endsWith('.')) return [targetKey];
  return [targetKey, `${targetKey}.`];
}

export const DEFAULT_WHATSAPP_URL = 'https://wa.me/6288236262247';
export const DEFAULT_WHATSAPP_TELEPHONE = '+6288236262247';

/**
 * Normalizes Indonesian phone numbers for WhatsApp `wa.me` links, including Excel imports that drop leading zero.
 */
export function normalizeIndonesianPhone(raw: unknown): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  const hasExplicitPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('620')) return `62${digits.slice(3)}`;
  if (digits.startsWith('62')) return digits;
  if (!hasExplicitPlus && /^8[1-9][0-9]{6,12}$/.test(digits)) return `62${digits}`;
  return digits;
}

/**
 * Normalizes WhatsApp links (e.g. `https://wa.me/0882...` -> `https://wa.me/62882...`)
 * so mobile WhatsApp clients always receive an international country code.
 */
export function normalizeWhatsAppUrl(
  rawUrl?: string | null,
  fallbackUrl = DEFAULT_WHATSAPP_URL
): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return fallbackUrl;

  if (/^\+?[0-9\s().-]+$/.test(trimmed)) {
    const normalized = normalizeIndonesianPhone(trimmed);
    return normalized ? `https://wa.me/${normalized}` : fallbackUrl;
  }

  const candidate = /^(?:https?:)?\/\//i.test(trimmed)
    ? trimmed.startsWith('//')
      ? `https:${trimmed}`
      : trimmed
    : /^wa\.me\b|^(?:api\.|web\.)?whatsapp\.com\b/i.test(trimmed)
      ? `https://${trimmed}`
      : trimmed;

  try {
    const parsed = new URL(candidate);
    const host = parsed.hostname.toLowerCase();

    if (host === 'wa.me' || host === 'www.wa.me') {
      parsed.protocol = 'https:';
      parsed.hostname = 'wa.me';
      const pathSegmentRaw = parsed.pathname.replace(/^\/+|\/+$/g, '');
      let pathSegment = pathSegmentRaw;
      try {
        pathSegment = decodeURIComponent(pathSegmentRaw);
      } catch {
        // Keep raw segment if percent-encoding is malformed
      }

      if (pathSegment && /^\+?[0-9\s().-]+$/.test(pathSegment)) {
        const normalized = normalizeIndonesianPhone(pathSegment);
        if (normalized) parsed.pathname = `/${normalized}`;
      } else if (!pathSegment && parsed.searchParams.has('phone')) {
        const phoneParam = parsed.searchParams.get('phone') || '';
        const normalized = normalizeIndonesianPhone(phoneParam);
        if (normalized) parsed.searchParams.set('phone', normalized);
      }
      return parsed.toString();
    }

    if (host === 'api.whatsapp.com' || host === 'whatsapp.com' || host === 'www.whatsapp.com') {
      parsed.protocol = 'https:';
      if (parsed.searchParams.has('phone')) {
        const phoneParam = parsed.searchParams.get('phone') || '';
        const normalized = normalizeIndonesianPhone(phoneParam);
        if (normalized) parsed.searchParams.set('phone', normalized);
      }
      return parsed.toString();
    }

    return trimmed;
  } catch {
    return fallbackUrl;
  }
}

export function formatWhatsAppTelephone(
  rawUrl?: string | null,
  fallbackTelephone = DEFAULT_WHATSAPP_TELEPHONE
): string {
  const normalizedUrl = normalizeWhatsAppUrl(rawUrl, '');
  if (!normalizedUrl) return fallbackTelephone;
  try {
    const parsed = new URL(normalizedUrl);
    const pathSegment = decodeURIComponent(parsed.pathname.replace(/^\/+|\/+$/g, ''));
    if (/^[0-9]+$/.test(pathSegment)) {
      return `+${pathSegment}`;
    }
    const phoneParam = parsed.searchParams.get('phone');
    if (phoneParam) {
      const normalized = normalizeIndonesianPhone(phoneParam);
      if (normalized) return `+${normalized}`;
    }
  } catch {
    // Fallback below
  }
  return fallbackTelephone;
}

/**
 * Splits a single CSV line while respecting quoted values containing commas/semicolons.
 */
export function parseCsvLine(line: string, delimiter = ','): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  return cells;
}

export function getEventSessionQuotas(content: any, minCount = 2): Array<number | null> {
  const stored = Array.isArray(content?.sessionQuotas) ? content.sessionQuotas : [];
  const count = Math.max(minCount, stored.length, 2);
  return Array.from({ length: count }, (_, idx) => {
    const raw = stored[idx];
    if (raw === null || raw === undefined || raw === '') return null;
    const num = Number(raw);
    return Number.isFinite(num) && num > 0 ? Math.round(num) : null;
  });
}

export function getEventGroupKey(index: number): GuestEventGroup {
  if (index >= 0 && index < 26) {
    return `event_${String.fromCharCode(97 + index)}`;
  }
  return `event_${Math.max(1, index + 1)}`;
}

export function getEventGroupCode(group: string): string {
  const match = /^event_([a-z0-9]+)$/i.exec(String(group || '').trim());
  return match ? `Event ${match[1].toUpperCase()}` : 'Event A';
}

export function getEventSessionLabels(content: any, minCount = 2): string[] {
  const stored = Array.isArray(content?.sessionLabels) ? content.sessionLabels : [];
  const count = Math.max(minCount, stored.length, 2);
  return Array.from({ length: count }, (_, idx) => {
    const val = typeof stored[idx] === 'string' ? stored[idx].trim() : '';
    if (val) return val;
    if (idx === 0 && typeof content?.eventALabel === 'string') return content.eventALabel.trim();
    if (idx === 1 && typeof content?.eventBLabel === 'string') return content.eventBLabel.trim();
    return '';
  });
}

export function isMissingColumnError(error: any, columnNames: string[]): boolean {
  const code = String(error?.code || '');
  const msg = String(error?.message || '');
  if (code !== '42703' && code !== 'PGRST204' && !msg.includes('column')) return false;
  return columnNames.some((col) => msg.includes(col));
}

export function isMissingRelationError(error: any, tableNames: string[]): boolean {
  const code = String(error?.code || '');
  const msg = String(error?.message || '').toLowerCase();
  if (
    code !== '42P01' &&
    code !== 'PGRST205' &&
    !msg.includes('could not find the table') &&
    !msg.includes('does not exist')
  ) {
    return false;
  }
  return tableNames.some((table) => msg.includes(table.toLowerCase()));
}

export function isMissingRpcError(error: any, fnNames: string[]): boolean {
  const code = String(error?.code || '');
  const msg = String(error?.message || '').toLowerCase();
  if (
    code !== '42883' &&
    code !== 'PGRST202' &&
    !msg.includes('could not find the function') &&
    !msg.includes('does not exist')
  ) {
    return false;
  }
  return fnNames.some((fn) => msg.includes(fn.toLowerCase()));
}

export interface GuestEventOption {
  value: GuestEventGroup;
  code: string;
  label: string;
  shortLabel: string;
  scheduleText: string;
  quota: number | null;
  eventIndices: number[];
}

type LegacyEventLabels = { eventALabel?: string; eventBLabel?: string };

function resolveSessionLabelList(
  labelsOrLegacy: string[] | LegacyEventLabels | undefined,
  eventCount: number
): string[] {
  if (Array.isArray(labelsOrLegacy)) {
    return getEventSessionLabels({ sessionLabels: labelsOrLegacy }, eventCount);
  }
  return getEventSessionLabels(labelsOrLegacy || {}, eventCount);
}

/**
 * Builds dynamic guest session options from any number (2, 3, 4+) of wedding events.
 * Events sharing the same non-empty custom session label are grouped together automatically.
 */
export function buildGuestEventOptions(
  events: Array<{ event_name?: string; start_time?: string; end_time?: string }>,
  labelsOrLegacy?: string[] | LegacyEventLabels,
  quotas?: Array<number | null>
): GuestEventOption[] {
  const labels = resolveSessionLabelList(labelsOrLegacy, events.length);
  const safeEvents = events.length > 0 ? events : [{}, {}];
  const groups: Array<{
    value: GuestEventGroup;
    code: string;
    customLabel: string;
    eventIndices: number[];
  }> = [];
  const groupByLabel = new Map<string, number>();

  safeEvents.forEach((_ev, idx) => {
    const customLabel = String(labels[idx] || '').trim();
    const labelKey = customLabel ? normalizeGuestNameKey(customLabel) : '';
    if (labelKey && groupByLabel.has(labelKey)) {
      groups[groupByLabel.get(labelKey)!].eventIndices.push(idx);
      return;
    }

    const value = getEventGroupKey(idx);
    const groupIdx = groups.length;
    if (labelKey) groupByLabel.set(labelKey, groupIdx);
    groups.push({
      value,
      code: getEventGroupCode(value),
      customLabel,
      eventIndices: [idx]
    });
  });

  return groups.map((group, groupPos) => {
    const primaryEv = safeEvents[group.eventIndices[0]];
    const evNames = Array.from(
      new Set(group.eventIndices.map((idx) => String(safeEvents[idx]?.event_name || '').trim()).filter(Boolean))
    );
    const evTime = group.eventIndices
      .map((idx) => String(safeEvents[idx]?.start_time || '').trim())
      .filter(Boolean)
      .join(', ');
    const scheduleText = Array.from(
      new Set(
        group.eventIndices
          .map((idx) => {
            const start = String(safeEvents[idx]?.start_time || '').trim();
            const end = String(safeEvents[idx]?.end_time || '').trim();
            if (!start) return '';
            return end ? `${start} - ${end}` : start;
          })
          .filter(Boolean)
      )
    ).join(', ');
    const groupQuota = Array.isArray(quotas)
      ? group.eventIndices
          .map((idx) => quotas[idx])
          .find((q): q is number => typeof q === 'number' && Number.isFinite(q) && q > 0) ?? null
      : null;
    const shortLabel = group.customLabel || (evNames[0] ? `${group.code}: ${evNames[0]}` : group.code);
    const firstEvName = String(primaryEv?.event_name || '').trim();
    const joinedNames = evNames.join(' + ');
    const nameDetail = !group.customLabel || (joinedNames && joinedNames !== group.customLabel && firstEvName !== group.customLabel)
      ? joinedNames
      : '';
    const details = [group.customLabel ? nameDetail : evNames.slice(1).join(' + '), evTime].filter(Boolean).join(' · ');
    const defaultSuffix = groupPos === 0 ? ' (Default)' : '';
    const label = details ? `${shortLabel} — ${details}${defaultSuffix}` : `${shortLabel}${defaultSuffix}`;
    return {
      value: group.value,
      code: group.code,
      label,
      shortLabel,
      scheduleText,
      quota: groupQuota,
      eventIndices: group.eventIndices
    };
  });
}

export function normalizeEventGroup(
  value: unknown,
  optionsOrLegacy?: GuestEventOption[] | LegacyEventLabels
): GuestEventGroup {
  const options = Array.isArray(optionsOrLegacy) ? optionsOrLegacy : undefined;
  const fallbackValue = options?.[0]?.value || 'event_a';
  const raw = normalizeGuestNameKey(value);
  if (!raw) return fallbackValue;

  const eventMatch = /^event[\s_-]*([a-z])$/i.exec(raw);
  if (eventMatch) {
    const candidate = `event_${eventMatch[1].toLowerCase()}`;
    if (!options || options.some((o) => o.value === candidate)) return candidate;
  }

  if (/^[a-z]$/i.test(raw)) {
    const candidate = `event_${raw.toLowerCase()}`;
    if (!options || options.some((o) => o.value === candidate)) return candidate;
  }

  if (/^\d+$/.test(raw)) {
    const num = Number(raw);
    if (options && num >= 1 && num <= options.length) {
      return options[num - 1].value;
    }
    if (num >= 1 && num <= 26) {
      return getEventGroupKey(num - 1);
    }
  }

  if (options) {
    const exactMatch = options.find((opt) => {
      const s = normalizeGuestNameKey(opt.shortLabel);
      const c = normalizeGuestNameKey(opt.code);
      return raw === s || raw === c || raw === opt.value;
    });
    if (exactMatch) return exactMatch.value;

    const partialMatch = options.find((opt) => {
      const s = normalizeGuestNameKey(opt.shortLabel);
      return s.length > 0 && raw.includes(s);
    });
    if (partialMatch) return partialMatch.value;
  } else if (!Array.isArray(optionsOrLegacy) && optionsOrLegacy) {
    const labelB = normalizeGuestNameKey(optionsOrLegacy.eventBLabel);
    if (labelB && (raw === labelB || raw.includes(labelB))) return 'event_b';
  }

  return fallbackValue;
}

export interface SessionSummaryStat {
  value: GuestEventGroup;
  shortLabel: string;
  scheduleText: string;
  quota: number | null;
  invitedCount: number;
  sentCount: number;
  openedCount: number;
  attendingRsvps: number;
  attendingPax: number;
  declinedRsvps: number;
  tentativeRsvps: number;
  totalRsvps: number;
}

/**
 * Aggregates invited counts, send/open progress, and RSVP pax counts per session option.
 */
export function buildSessionRsvpSummary(
  eventOptions: GuestEventOption[],
  sentInvitations: Array<{ eventGroup?: string | null; sentAt?: string | null; openedAt?: string | null }>,
  rsvps: Array<{ eventGroup?: string | null; attendanceStatus?: string; guestCount?: number }>
): SessionSummaryStat[] {
  const defaultGroup = eventOptions[0]?.value || 'event_a';
  const buckets = new Map<string, SessionSummaryStat>();

  for (const opt of eventOptions) {
    buckets.set(opt.value, {
      value: opt.value,
      shortLabel: opt.shortLabel,
      scheduleText: opt.scheduleText,
      quota: opt.quota,
      invitedCount: 0,
      sentCount: 0,
      openedCount: 0,
      attendingRsvps: 0,
      attendingPax: 0,
      declinedRsvps: 0,
      tentativeRsvps: 0,
      totalRsvps: 0
    });
  }

  for (const guest of sentInvitations || []) {
    const key = guest.eventGroup && buckets.has(guest.eventGroup) ? guest.eventGroup : defaultGroup;
    const stat = buckets.get(key);
    if (!stat) continue;
    stat.invitedCount += 1;
    if (guest.sentAt || guest.openedAt) stat.sentCount += 1;
    if (guest.openedAt) stat.openedCount += 1;
  }

  for (const rsvp of rsvps || []) {
    const key = rsvp.eventGroup && buckets.has(rsvp.eventGroup) ? rsvp.eventGroup : defaultGroup;
    const stat = buckets.get(key);
    if (!stat) continue;
    stat.totalRsvps += 1;
    const status = String(rsvp.attendanceStatus || '').toLowerCase();
    if (status === 'attending') {
      stat.attendingRsvps += 1;
      stat.attendingPax += Number(rsvp.guestCount || 0) || 0;
    } else if (status === 'declined') {
      stat.declinedRsvps += 1;
    } else {
      stat.tentativeRsvps += 1;
    }
  }

  return Array.from(buckets.values());
}

const QUERY_PARAM_TOKEN_RE = /^[A-Za-z_][A-Za-z0-9_.-]*=/;

/**
 * Trims the `?to=` query parameter and treats blank/whitespace values as `null`.
 */
export function normalizeGuestQueryParam(rawValue: string | null | undefined): string | null {
  if (typeof rawValue !== 'string') return null;
  const trimmed = rawValue.trim();
  return trimmed ? trimmed : null;
}

/**
 * Extracts the `?to=` guest name from a URL or raw query string while recovering
 * unencoded `&` inside the name (e.g. `?to=Tes+&+Admin` -> `"Tes & Admin"`).
 * Stops before any subsequent `key=value` parameter such as `fbclid=` or `utm_source=`.
 */
export function extractGuestQueryParam(urlOrSearch: URL | string | null | undefined): string | null {
  if (!urlOrSearch) return null;

  let rawSearch = '';
  if (typeof urlOrSearch === 'string') {
    const withoutHash = urlOrSearch.split('#')[0];
    const qIndex = withoutHash.indexOf('?');
    if (qIndex !== -1) {
      rawSearch = withoutHash.slice(qIndex + 1);
    } else if (/^https?:\/\//i.test(withoutHash)) {
      return null;
    } else {
      rawSearch = withoutHash;
    }
  } else {
    rawSearch = urlOrSearch.search.replace(/^\?/, '');
  }

  if (!rawSearch) return null;

  const match = /(?:^|&)to=/.exec(rawSearch);
  if (!match) return null;

  const afterTo = rawSearch.slice(match.index + match[0].length);
  const segments = afterTo.split('&');
  const keptSegments: string[] = [segments[0]];

  for (let i = 1; i < segments.length; i++) {
    if (QUERY_PARAM_TOKEN_RE.test(segments[i])) break;
    keptSegments.push(segments[i]);
  }

  while (keptSegments.length > 1 && keptSegments[keptSegments.length - 1] === '') {
    keptSegments.pop();
  }

  const rawValue = keptSegments.join('&');
  if (!rawValue) return null;

  // Protect literal `&` as `%26` so URLSearchParams decodes `+` as space and `%xx` sequences safely.
  const decoded = new URLSearchParams(`to=${rawValue.replace(/&/g, '%26')}`).get('to');
  return normalizeGuestQueryParam(decoded);
}

/**
 * Returns whether the invitation cover should render the guest greeting ("Kepada Yth. / Nama Tamu").
 * Hides the greeting only when `sections.hideGuestWithoutTo` is enabled and no `?to=` name is provided.
 */
export function shouldShowCoverGuestName(
  sections: Partial<SectionToggles> | Record<string, any> | null | undefined,
  guestName: string | null | undefined
): boolean {
  if (normalizeGuestQueryParam(guestName)) return true;
  return !Boolean(sections?.hideGuestWithoutTo);
}

/**
 * Resolves the active background hero video URL while honoring `sections.heroVideoEnabled`.
 * Preserves legacy live invitations where `heroVideoEnabled` is undefined and `assets.heroVideo` exists.
 */
export function resolveEffectiveHeroVideo(
  sections: Partial<SectionToggles> | Record<string, any> | null | undefined,
  assets: { heroVideo?: string | null } | null | undefined
): string {
  const raw = typeof assets?.heroVideo === 'string' ? assets.heroVideo.trim() : '';
  if (!raw) return '';
  if (sections?.heroVideoEnabled === false) return '';
  return raw;
}

function normalizeSlideUrl(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (value && typeof value === 'object' && typeof (value as any).src === 'string') {
    return (value as any).src.trim();
  }
  return '';
}

/**
 * Removes any cover URLs from an explicit background slider URL list while
 * preserving order and deduplicating entries.
 */
export function stripCoverFromSliderImages(
  urls: unknown[] | null | undefined,
  coverUrls: Array<unknown>
): string[] {
  if (!Array.isArray(urls)) return [];
  const excluded = new Set(coverUrls.map(normalizeSlideUrl).filter(Boolean));
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of urls) {
    const url = normalizeSlideUrl(item);
    if (!url || excluded.has(url) || seen.has(url)) continue;
    seen.add(url);
    result.push(url);
  }
  return result;
}

/**
 * Resolves background slider images while excluding the cover photo whenever
 * non-cover images are available so the cover image never repeats in the bg slider.
 */
export function resolveBgSliderImages<T = any>(options: {
  themeAssets?: Record<string, any> | null;
  gallery?: Array<{ image_url?: unknown; url?: unknown } | string> | null;
  coverImage?: unknown;
  fallbackImages?: unknown[];
  preferGallery?: boolean;
}): T[] {
  const { themeAssets, gallery, coverImage, fallbackImages = [], preferGallery = false } = options;

  const explicitBg = Array.isArray(themeAssets?.bgSliderImages) ? themeAssets.bgSliderImages : [];
  const explicitSlider = Array.isArray(themeAssets?.sliderImages) ? themeAssets.sliderImages : [];
  const galleryItems = Array.isArray(gallery)
    ? gallery.map((item) => (typeof item === 'string' ? item : item?.image_url ?? item?.url))
    : [];

  let candidates: unknown[];
  if (explicitBg.some((v) => normalizeSlideUrl(v))) {
    candidates = explicitBg;
  } else if (explicitSlider.some((v) => normalizeSlideUrl(v))) {
    candidates = explicitSlider;
  } else if (preferGallery && galleryItems.some((v) => normalizeSlideUrl(v))) {
    candidates = galleryItems;
  } else {
    candidates = fallbackImages;
  }

  const coverUrls = new Set<string>(
    [coverImage, themeAssets?.coverImage].map(normalizeSlideUrl).filter(Boolean)
  );

  const dedupedAll: any[] = [];
  const seenAll = new Set<string>();
  for (const item of candidates) {
    const url = normalizeSlideUrl(item);
    if (!url || seenAll.has(url)) continue;
    seenAll.add(url);
    dedupedAll.push(item);
  }

  const nonCover = dedupedAll.filter((item) => !coverUrls.has(normalizeSlideUrl(item)));
  if (nonCover.length > 0) return nonCover as T[];

  const extraNonCover: any[] = [];
  for (const item of [...fallbackImages, ...galleryItems]) {
    const url = normalizeSlideUrl(item);
    if (!url || coverUrls.has(url) || seenAll.has(url)) continue;
    seenAll.add(url);
    extraNonCover.push(item);
  }
  if (extraNonCover.length > 0) return extraNonCover as T[];

  if (dedupedAll.length > 0) return dedupedAll as T[];
  const fallbackCover = coverImage || themeAssets?.coverImage;
  return normalizeSlideUrl(fallbackCover) ? [fallbackCover as T] : [];
}

/**
 * Normalizes and deduplicates an ordered list of cover slideshow image URLs.
 */
export function normalizeCoverSliderUrls(urls: unknown[] | null | undefined): string[] {
  return stripCoverFromSliderImages(urls, []);
}

/**
 * Resolves cover-only slideshow images when `sections.coverSlideshowEnabled` is not disabled.
 * Keeps cover slides strictly isolated from the background slider and gallery.
 */
export function resolveCoverSliderImages<T = any>(options: {
  sections?: Partial<SectionToggles> | Record<string, any> | null;
  themeAssets?: Record<string, any> | null;
  coverImage?: unknown;
}): T[] {
  const { sections, themeAssets, coverImage } = options;
  if (sections?.coverSlideshowEnabled === false) return [];

  const slides = normalizeCoverSliderUrls(themeAssets?.coverSliderImages);
  if (slides.length === 0) return [];

  // A single extra cover slide alternates with the primary cover photo so it still cycles.
  if (slides.length === 1) {
    const mainCover = coverImage || themeAssets?.coverImage;
    const mainUrl = normalizeSlideUrl(mainCover);
    if (mainUrl && mainUrl !== slides[0]) {
      return [mainCover, ...slides] as T[];
    }
  }

  return slides as T[];
}

export const DEFAULT_RSVP_MAX_GUESTS = 5;
export const MAX_RSVP_GUEST_LIMIT = 50;

/**
 * Validates user/API-supplied RSVP max-guest input (`1..50` or blank for default).
 */
export function parseRsvpMaxGuestsInput(raw: unknown): number | null {
  if (raw === undefined || raw === null) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_RSVP_GUEST_LIMIT) {
    throw new Error(`Maksimal tamu RSVP harus bilangan bulat antara 1 dan ${MAX_RSVP_GUEST_LIMIT}.`);
  }
  return parsed;
}

/**
 * Reads an explicitly configured RSVP guest-count limit if valid, or null when unconfigured.
 */
export function getConfiguredRsvpMaxGuests(content?: Record<string, any> | null): number | null {
  const raw = content?.rsvpMaxGuests ?? content?.rsvpMaxCount ?? content?.maxRsvpGuests;
  if (raw === undefined || raw === null || String(raw).trim() === '') return null;
  const parsed = Number(String(raw).trim());
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_RSVP_GUEST_LIMIT) return null;
  return parsed;
}

/**
 * Resolves the max guest count shown in RSVP form dropdowns (defaults to 5).
 */
export function resolveRsvpMaxGuests(content?: Record<string, any> | null): number {
  return getConfiguredRsvpMaxGuests(content) ?? DEFAULT_RSVP_MAX_GUESTS;
}

/**
 * Builds `<option>` entries `1..max` for the invitation RSVP guest-count selector.
 */
export function buildRsvpGuestCountOptions(
  content?: Record<string, any> | null,
  locale: 'id' | 'en' = 'id'
): Array<{ value: number; label: string }> {
  const max = resolveRsvpMaxGuests(content);
  return Array.from({ length: max }, (_, idx) => {
    const value = idx + 1;
    const label = locale === 'en'
      ? `${value} ${value === 1 ? 'Guest' : 'Guests'}`
      : `${value} Orang`;
    return { value, label };
  });
}

export type ParentDeceasedStyle = 'default' | 'cross';

export interface ParentLineToken {
  type: 'text' | 'cross';
  value: string;
}

const DECEASED_MARKER_RE = /✝[\uFE0E\uFE0F]?|†|\b(?:Almarhumah\.?|Almarhum\.?|Almh\.?|Alm\.?)(?=\s|\)|,|;|$)/gi;

/**
 * Normalizes the deceased-parent rendering option (`'cross'` triggers inline cross SVG icons).
 */
export function normalizeParentDeceasedStyle(raw: unknown): ParentDeceasedStyle {
  return typeof raw === 'string' && raw.trim().toLowerCase() === 'cross' ? 'cross' : 'default';
}

/**
 * Returns true only when an invitation explicitly opts in to rendering cross SVG icons.
 */
export function shouldUseDeceasedCrossIcon(content?: Record<string, any> | null): boolean {
  return normalizeParentDeceasedStyle(content?.parentDeceasedStyle) === 'cross';
}

/**
 * Splits a rendered parent line into plain text and cross-marker tokens when `useCrossIcon` is enabled.
 */
export function splitDeceasedMarkerTokens(line: string, useCrossIcon = false): ParentLineToken[] {
  if (!line) return [];
  if (!useCrossIcon) return [{ type: 'text', value: line }];

  const tokens: ParentLineToken[] = [];
  const regex = new RegExp(DECEASED_MARKER_RE.source, 'gi');
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: line.slice(lastIndex, match.index) });
    }
    tokens.push({ type: 'cross', value: match[0] });
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < line.length) {
    tokens.push({ type: 'text', value: line.slice(lastIndex) });
  }

  return tokens.length > 0 ? tokens : [{ type: 'text', value: line }];
}

export interface NormalizedGiftFields {
  bankName: string;
  accountNumber: string;
  accountName: string;
  qrisUrl: string | null;
}

/**
 * Matches bank/method labels representing QR-only gift destinations (e.g., "QRIS", "QR Code").
 */
export function isQrBankLabel(bankName?: string | null): boolean {
  return /\bqr(?:is)?\b/i.test(String(bankName || '').trim());
}

/**
 * Normalizes and validates one gift entry; QR-capable cards do not require an account number.
 */
export function normalizeAndValidateGiftEntry(
  raw: {
    bankName?: string | null;
    accountNumber?: string | null;
    accountName?: string | null;
    qrisUrl?: string | null;
    hasQrisFile?: boolean;
  },
  index: number
): NormalizedGiftFields | null {
  const rawBank = String(raw.bankName || '').trim();
  const accountNumber = String(raw.accountNumber || '').trim();
  const accountName = String(raw.accountName || '').trim();
  const qrisUrl = String(raw.qrisUrl || '').trim() || null;
  const hasQrisFile = Boolean(raw.hasQrisFile);

  if (!rawBank && !accountNumber && !accountName && !qrisUrl && !hasQrisFile) {
    return null;
  }

  const giftNumber = index + 1;
  if (qrisUrl && (!/^(https?:\/\/|\/)/i.test(qrisUrl) || /\s/.test(qrisUrl))) {
    throw new Error(`gift ${giftNumber} QRIS URL must start with https://, http://, or /.`);
  }

  const isQrMode = Boolean(qrisUrl || hasQrisFile || (!accountNumber && isQrBankLabel(rawBank)));
  if (isQrMode) {
    return {
      bankName: rawBank || 'QRIS',
      accountNumber,
      accountName,
      qrisUrl
    };
  }

  if (!rawBank) throw new Error(`gift ${giftNumber} bank name is required.`);
  if (!accountNumber) throw new Error(`gift ${giftNumber} account number is required.`);
  if (!accountName) throw new Error(`gift ${giftNumber} account name is required.`);

  return {
    bankName: rawBank,
    accountNumber,
    accountName,
    qrisUrl: null
  };
}



