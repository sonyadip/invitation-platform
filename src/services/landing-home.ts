import type { PlatformSettings } from './platform-settings';

export interface TemplateVariant {
  label: string;
  previewUrl: string;
  waTheme: string;
  price: string;
  promoPrice: string;
  ctaLabel?: string;
}

export interface TemplateCard {
  key: string;
  name: string;
  category: 'pernikahan' | 'metatah';
  price: string;
  promoPrice: string | null;
  image: string;
  hasVariants?: boolean;
  variantsGroupLabel?: string;
  variants?: TemplateVariant[] | null;
}

export interface FaqItem {
  q: string;
  a: string;
}

export interface FeatureItem {
  name: string;
  desc: string;
}

export interface AddonItem extends FeatureItem {
  price: string;
}

export interface ProcessStep {
  num: string;
  delay: string;
  title: string;
  desc: string;
}

export interface DashboardTab {
  key: string;
  label: string;
  title: string;
  desc: string;
  image: string;
  width: number;
  height: number;
  alt: string;
}

const DEFAULT_TEMPLATE_ENTRIES: Array<Omit<TemplateCard, 'image' | 'hasVariants' | 'variants'>> = [
  { key: 'memoire', name: 'Memoire', category: 'pernikahan', price: 'Rp 450.000', promoPrice: 'Rp 300.000' },
  { key: 'lumiere', name: 'Lumiere', category: 'pernikahan', price: 'Rp 450.000', promoPrice: 'Rp 300.000' },
  { key: 'lumiere-metatah', name: 'Lumiere', category: 'metatah', price: 'Rp 300.000', promoPrice: 'Rp 200.000' },
  { key: 'lumiere-metatah-v2', name: 'Lumiere v2', category: 'metatah', price: 'Rp 300.000', promoPrice: 'Rp 200.000' },
  { key: 'nocturne', name: 'Nocturne', category: 'pernikahan', price: 'Rp 450.000', promoPrice: 'Rp 300.000' },
  { key: 'atelier', name: 'Atelier', category: 'pernikahan', price: 'Rp 450.000', promoPrice: 'Rp 300.000' },
  { key: 'serenade', name: 'Serenade', category: 'pernikahan', price: 'Rp 450.000', promoPrice: 'Rp 300.000' },
  { key: 'allure', name: 'Allure', category: 'pernikahan', price: 'Rp 450.000', promoPrice: 'Rp 300.000' },
  { key: 'editorial', name: 'Editorial', category: 'pernikahan', price: 'Rp 300.000', promoPrice: 'Rp 220.000' },
  { key: 'deauville', name: 'Deauville', category: 'pernikahan', price: 'Rp 300.000', promoPrice: 'Rp 220.000' },
  { key: 'terre', name: 'Terre', category: 'pernikahan', price: 'Rp 200.000', promoPrice: 'Rp 150.000' },
  { key: 'noir', name: 'Noir', category: 'pernikahan', price: 'Rp 200.000', promoPrice: 'Rp 150.000' },
  { key: 'air', name: 'Air', category: 'pernikahan', price: 'Rp 200.000', promoPrice: 'Rp 150.000' }
];

const TIERED_TEMPLATE_PRICING: Record<
  string,
  { price?: string; promoPrice: string; withVideoPromoPrice?: string; tanpaFotoPromoPrice?: string }
> = {
  memoire: { promoPrice: 'Rp 280.000', withVideoPromoPrice: 'Rp 300.000' },
  lumiere: { promoPrice: 'Rp 280.000', withVideoPromoPrice: 'Rp 300.000' },
  'lumiere-metatah': { price: 'Rp 300.000', promoPrice: 'Rp 200.000', tanpaFotoPromoPrice: 'Rp 180.000' },
  'lumiere-metatah-v2': { price: 'Rp 300.000', promoPrice: 'Rp 200.000', tanpaFotoPromoPrice: 'Rp 180.000' },
  nocturne: { promoPrice: 'Rp 280.000', withVideoPromoPrice: 'Rp 300.000' },
  atelier: { promoPrice: 'Rp 280.000', withVideoPromoPrice: 'Rp 300.000' },
  serenade: { promoPrice: 'Rp 280.000', withVideoPromoPrice: 'Rp 300.000' },
  allure: { promoPrice: 'Rp 250.000' },
  editorial: { promoPrice: 'Rp 200.000', withVideoPromoPrice: 'Rp 220.000' },
  deauville: { promoPrice: 'Rp 200.000', withVideoPromoPrice: 'Rp 220.000' }
};

const REQUIRED_CARD_KEYS = ['terre', 'nocturne', 'serenade', 'allure', 'memoire'] as const;
const BACKGROUND_VIDEO_VARIANT_KEYS = new Set([
  'memoire',
  'lumiere',
  'atelier',
  'serenade',
  'editorial',
  'nocturne',
  'deauville'
]);

export const LANDING_NAV_ITEMS: ReadonlyArray<readonly [string, string]> = [
  ['Koleksi', '#templates'],
  ['Alur', '#process'],
  ['Dashboard', '#dashboard'],
  ['Fitur', '#features'],
  ['FAQ', '#faq'],
  // ['Konsultasi', '#booking'],
  ['Login', '/login']
];

export const LANDING_FEATURES: readonly FeatureItem[] = [
  {
    name: 'Tamu Tanpa Batas',
    desc: 'Undang sebanyak mungkin keluarga dan rekan dengan sapaan nama tamu personal di link maupun via Dashboard Tamu.'
  },
  {
    name: 'RSVP & Ucapan',
    desc: 'Form konfirmasi kehadiran dan doa restu langsung di halaman undangan yang terekap otomatis secara real-time.'
  },
  {
    name: 'Amplop Digital',
    desc: 'Cantumkan nomor rekening atau QR dompet digital lengkap dengan tombol salin cepat untuk memudahkan tamu.'
  },
  {
    name: 'Navigasi Maps',
    desc: 'Sematkan titik lokasi acara yang terhubung langsung dengan Google Maps agar tamu tidak kesulitan menuju venue.'
  },
  {
    name: 'Total 15 Foto',
    desc: 'Kuota standar hingga 15 foto resolusi tinggi untuk foto sampul, profil mempelai, galeri, dan bagian penutup.'
  },
  {
    name: 'Musik Latar',
    desc: 'Bebas request lagu favorit Anda—putar musik latar otomatis dengan kontrol putar/jeda saat undangan dibuka tamu.'
  },
  {
    name: 'Hitung Mundur',
    desc: 'Penghitung waktu mundur real-time menuju hari, jam, dan menit acara dimulai untuk menjaga antusiasme tamu.'
  },
  {
    name: 'Kisah Cinta',
    desc: 'Abadikan perjalanan momen spesial Anda dan pasangan dalam linimasa cerita yang ringkas dan menyentuh.'
  },
  {
    name: 'Total 1 Video',
    desc: 'Kuota 1 video untuk latar sinematik di pembuka atau cuplikan prewedding pada tema yang mendukung video.'
  },
  {
    name: 'Simpan Kalender',
    desc: 'Tombol sekali ketuk bagi tamu untuk menyimpan jadwal acara langsung ke Google Calendar atau kalender ponsel.'
  },
  {
    name: 'Link Instagram',
    desc: 'Tautkan profil Instagram mempelai di bagian profil agar tamu dapat terhubung lebih dekat sebelum hari H.'
  },
  {
    name: 'Aktif 3 Bulan',
    desc: 'Tautan undangan tetap dapat diakses hingga 3 bulan setelah acara selesai beserta seluruh arsip ucapan & RSVP.'
  },
  {
    name: 'Dashboard Analytics',
    desc: 'Pantau jumlah pengunjung, status pengiriman link undangan, dan ringkasan kehadiran tamu langsung dari dashboard.'
  },
  {
    name: 'Export Data Tamu',
    desc: 'Unduh rekap daftar tamu, konfirmasi kehadiran, jumlah pax, dan doa restu ke format Excel/CSV kapan saja.'
  }
];

export const LANDING_ADDONS: readonly AddonItem[] = [
  {
    name: 'Prioritas 12 jam',
    price: '+ 50.000',
    desc: 'Pengerjaan ekspres sehingga undangan digital siap ditinjau dan disebar maksimal 12 jam setelah seluruh data acara dan materi foto kami terima lengkap.'
  },
  {
    name: 'Multi-Sesi Tamu (1 Link)',
    price: '+ 75.000',
    desc: 'Satu link undangan yang otomatis menampilkan jadwal hadir, kuota, dan rekap RSVP berbeda untuk tiap kelompok tamu (misalnya Sesi Pagi, Sesi Sore, atau VIP).'
  },
  {
    name: 'Mode Private Link',
    price: '+ 50.000',
    desc: 'Akses undangan dibatasi khusus bagi tamu yang terdaftar di Dashboard Tamu melalui link personalnya, sehingga pengunjung tanpa undangan resmi tidak dapat membuka detail acara.'
  },
  {
    name: 'Bundle Multi-Sesi + Private',
    price: '+ 100.000',
    desc: 'Paket gabungan Multi-Sesi Tamu dan Mode Private Link dalam satu link undangan—jadwal tamu tertata per sesi sekaligus menjaga privasi acara secara penuh (hemat 25rb).'
  },
  {
    name: 'Tambah Foto',
    price: '+ 20.000 / 5 foto',
    desc: 'Tambahan kapasitas galeri kelipatan 5 foto dari kuota standar 15 foto, ideal untuk menampilkan lebih banyak momen prewedding maupun rangkaian acara.'
  },
  {
    name: 'Tambah Video',
    price: '+ 20.000 / video',
    desc: 'Tambahan slot 1 video di luar kuota standar 1 video untuk menyisipkan teaser prewedding, dokumentasi, atau video ucapan tambahan di dalam undangan.'
  },
  {
    name: 'Aktif Selamanya',
    price: '+ 50.000',
    desc: 'Masa aktif tautan undangan diperpanjang secara permanen tanpa batas 3 bulan—seluruh foto, cerita, dan arsip ucapan & RSVP tetap dapat dibuka sebagai kenangan.'
  }
];

export const LANDING_PROCESS_STEPS: readonly ProcessStep[] = [
  {
    num: '01',
    delay: '100ms',
    title: 'Siapkan Data Acara',
    desc: 'Kirimkan detail acara dan foto Anda melalui WhatsApp atau formulir pemesanan.'
  },
  {
    num: '02',
    delay: '200ms',
    title: 'Kita Proses',
    desc: 'Tim kami merangkai dan menyesuaikan undangan Anda hingga rapi dan siap ditinjau.'
  },
  {
    num: '03',
    delay: '300ms',
    title: 'Undangan Siap Disebarkan',
    desc: 'Tautan undangan aktif dan siap Anda bagikan langsung ke keluarga serta para tamu.'
  }
];

export const LANDING_DASHBOARD_TABS: readonly DashboardTab[] = [
  {
    key: 'home',
    label: 'Dashboard',
    title: 'Pantau Semuanya',
    desc: 'Lihat ringkasan lengkap undangan: statistik RSVP, jumlah tamu, countdown hari H, rangkaian acara, dan ucapan terbaru dalam satu halaman.',
    image: '/images/dashboard/dashboard-home.webp',
    width: 1385,
    height: 967,
    alt: 'Dashboard Manajemen Undangan Digital Senadda'
  },
  {
    key: 'kirim',
    label: 'Kirim Undangan',
    title: 'Kirim dengan Mudah',
    desc: 'Pilih template pesan sesuai nada (Formal, Teman, Keluarga), kelola daftar tamu per sesi acara, import CSV masal, pantau status terkirim, dan kirim undangan langsung via WhatsApp dalam satu klik.',
    image: '/images/dashboard/dashboard-kirim.webp',
    width: 1385,
    height: 970,
    alt: 'Kirim Undangan Digital WhatsApp - Senadda'
  },
  {
    key: 'rsvp',
    label: 'RSVP',
    title: 'Lacak Kehadiran',
    desc: 'Ringkasan RSVP real-time lengkap dengan kuota per sesi, siapa yang hadir, total pax, filter per sesi & status, serta export data tamu ke Excel kapan saja.',
    image: '/images/dashboard/dashboard-rsvp.webp',
    width: 1384,
    height: 969,
    alt: 'Lacak RSVP & Buku Tamu Undangan Digital - Senadda'
  }
];

export const LANDING_FAQS: readonly FaqItem[] = [
  {
    q: 'Bagaimana cara mengisi nama tamu dan membagikan undangan?',
    a: 'Tambahkan <code>?to=Nama+Tamu</code> di akhir link undangan (ganti spasi dengan tanda +). Contoh: <code>senadda.id/rama-ayu?to=Putu+Putra</code>. Link langsung siap disalin dan dikirim.<br><br>Selain cara manual, Anda juga mendapat akses <strong>Dashboard Tamu</strong> jika ingin memasukkan daftar nama sekaligus agar sistem menghasilkan link unik tiap tamu secara otomatis.'
  },
  {
    q: 'Berapa lama proses pembuatan undangan digital?',
    a: 'Pembuatan standar memakan waktu <strong>1 hingga 3 hari kerja</strong> setelah data acara dan materi foto kami terima lengkap. Butuh mendesak? Tersedia fasilitas <strong>Prioritas 12 Jam</strong> agar undangan siap disebar maksimal 12 jam setelah data lengkap.'
  },
  {
    q: 'Bagaimana jika kami belum memiliki video prewedding?',
    a: 'Tidak masalah. Untuk tema yang memiliki latar video, kami dapat menggantinya dengan fitur <strong>galeri foto dinamis (photo slider)</strong> yang memutar foto-foto Anda secara bergantian dengan transisi yang halus.'
  },
  {
    q: 'Apakah ada batasan revisi jika ada kesalahan data atau perubahan?',
    a: 'Untuk perbaikan data teks (seperti ejaan nama, gelar adat, jam, penyesuaian lokasi, dan kutipan) maupun penyesuaian foto dan lagu latar, kami berikan <strong>revisi sepuasnya</strong>. Anda juga mendapatkan kesempatan merombak susunan section sebelum undangan disebarkan.'
  },
  {
    q: 'Berapa lama link undangan akan tetap aktif?',
    a: 'Tautan undangan akan tetap aktif hingga <strong>3 bulan setelah acara selesai</strong>. Seluruh rekapan doa restu, ucapan selamat, dan konfirmasi kehadiran dari para tamu tetap tersimpan aman dan dapat Anda akses kapan saja. Tersedia juga addon <strong>Aktif Selamanya</strong> agar tautan tetap aktif tanpa batas waktu.'
  },
  {
    q: 'Bagaimana jika ada perubahan jadwal atau lokasi setelah undangan disebar?',
    a: 'Cukup kabari tim kami perubahannya. Data undangan akan langsung diperbarui di sistem secara <em>real-time</em>, sehingga tamu yang membuka tautan yang sudah disebar akan otomatis melihat informasi terbaru tanpa perlu mengganti link.'
  },
  {
    q: 'Bagaimana cara memantau konfirmasi kehadiran (RSVP) dan ucapan tamu?',
    a: 'Setiap tamu dapat mengisi form konfirmasi kehadiran dan doa restu langsung di halaman undangan. Seluruh respons terekap otomatis di dashboard Anda secara rapi untuk memudahkan perkiraan kehadiran tamu dan porsi katering.'
  },
  {
    q: 'Apakah Senadda melayani undangan untuk acara adat Bali seperti Metatah / Mepandes?',
    a: 'Ya, tentu. Selain Pawiwahan (pernikahan), kami menyediakan template khusus <strong>Upacara Metatah / Mepandes</strong> dengan tata susunan upacara adat Bali, teks doa/mantra, serta pilihan varian desain dengan foto maupun tanpa foto.'
  },
  {
    q: 'Apakah kami bisa menggunakan lagu pilihan sendiri sebagai musik latar?',
    a: 'Bisa. Anda bebas memilih lagu favorit, lagu pop romantis, instrumen akustik, maupun instrumen tradisional Bali sebagai musik latar otomatis saat undangan dibuka oleh tamu.'
  },
  {
    q: 'Bagaimana alur pemesanan dan pembayarannya?',
    a: 'Pilih tema favorit Anda di katalog, lalu hubungi kami via WhatsApp. Tim kami akan mengirimkan formulir data acara serta instruksi pembayaran. Begitu data lengkap, undangan langsung kami proses.'
  },
  {
    q: 'Apakah 1 link undangan bisa membagi jam hadir tamu yang berbeda-beda (Multi-Sesi)?',
    a: 'Bisa. Dengan fitur <strong>Multi-Sesi Tamu</strong>, Anda cukup memakai satu link utama yang sama. Sistem otomatis menampilkan jadwal sesi, kuota, dan rekap RSVP masing-masing kelompok tamu (misalnya Sesi Siang, Sesi Sore, atau VIP) tanpa membingungkan tamu.'
  },
  {
    q: 'Bisakah undangan dibuat khusus untuk tamu terdaftar saja (Private Link)?',
    a: 'Bisa. Saat mode <strong>Private Guest Only</strong> diaktifkan, hanya tamu yang namanya terdaftar di Dashboard Tamu (dibuka melalui link personalnya) yang dapat mengakses detail undangan dan mengirim ucapan. Pengunjung tanpa undangan resmi akan melihat halaman pemberitahuan acara privat.'
  }
];

export const PUBLIC_CLIENT_ADS_SLUGS: ReadonlySet<string> = new Set([
  'krisna-setiani',
  'yudha-ninda',
  'yandre-fenni',
  'wahyu-amelia',
  'tu-ade-suaryani'
]);

export const LANDING_PAGE_KEYWORDS =
  'undangan digital bali, senada undangan digital, senadda, senadda id, senadda.id, senada, undangan senada, undangan senada bali, undangan digital senada, jasa undangan digital bali, undangan pernikahan bali, undangan pernikahan digital, undangan pawiwahan bali, undangan metatah bali, undangan mepandes, undangan digital denpasar, platform undangan digital';

export function buildWhatsAppBookingUrl(
  baseUrl?: string | null,
  templateName?: string,
  promoPrice?: string | null,
  variant: 'default' | 'home' | 'special-deal' | 'flash-sale' = 'default'
): string {
  const isPromo = variant === 'special-deal' || variant === 'flash-sale';
  const defaultBase = isPromo ? 'https://wa.me/6288236262247' : 'https://wa.me/6281234567890';
  const base = baseUrl || defaultBase;
  const message =
    isPromo
      ? templateName
        ? `Halo Admin Senadda, saya tertarik untuk membuat undangan digital dengan tema *${templateName}* seharga promo *${promoPrice || ''}*. Boleh minta informasi mengenai cara pemesanannya?`
        : 'Halo Admin Senadda, saya tertarik untuk membuat undangan digital dengan harga promo. Boleh minta informasi mengenai cara pemesanannya?'
      : templateName
        ? `Halo Admin, saya tertarik untuk membuat undangan digital dengan tema *${templateName}*. Boleh minta informasi mengenai cara pemesanannya?`
        : 'Halo Admin, saya ingin bertanya lebih lanjut mengenai pembuatan undangan digital.';
  const separator = base.includes('?') ? '&' : '?';
  return `${base}${separator}text=${encodeURIComponent(message)}`;
}

function resolveCategory(card: { category?: string | null; key?: string | null }): 'pernikahan' | 'metatah' {
  if (card.category && typeof card.category === 'string') {
    return card.category.toLowerCase().includes('metatah') ? 'metatah' : 'pernikahan';
  }
  return `${card.key || ''}`.toLowerCase().includes('metatah') ? 'metatah' : 'pernikahan';
}

function parsePrice(price?: string | null): number {
  return parseInt((price || '').replace(/\D/g, ''), 10) || 0;
}

function formatRupiah(value: number): string {
  return `Rp ${value.toLocaleString('id-ID')}`;
}

function normalizeCatalogCard(
  rawCard: Record<string, unknown>,
  imageMap: Record<string, string>,
  fallbackImage = '',
  useTieredPricing = true
): TemplateCard {
  const key = String(rawCard.key || '');
  const normalizedKey = key.trim().toLowerCase();
  const isMetatahCard = normalizedKey === 'lumiere-metatah' || normalizedKey === 'lumiere-metatah-v2';
  const isBgVideoCard = BACKGROUND_VIDEO_VARIANT_KEYS.has(normalizedKey);
  const rawName = typeof rawCard.name === 'string' && rawCard.name.trim() ? rawCard.name.trim() : undefined;
  const name =
    normalizedKey === 'lumiere-metatah'
      ? 'Lumiere'
      : normalizedKey === 'lumiere-metatah-v2'
        ? rawName || 'Lumiere v2'
        : rawName || 'Lumiere';
  const defaultPreview = normalizedKey === 'lumiere-metatah' ? '/preview/lumiere-metatah-v2' : `/preview/${normalizedKey}`;
  const cardPrice = String(rawCard.price || '');
  const cardPromoPrice =
    typeof rawCard.promo_price === 'string'
      ? rawCard.promo_price
      : typeof rawCard.promoPrice === 'string'
        ? rawCard.promoPrice
        : null;
  const tieredPricing = useTieredPricing ? TIERED_TEMPLATE_PRICING[normalizedKey] : undefined;
  const effectivePrice = tieredPricing?.price ?? cardPrice;
  const effectivePromoPrice = tieredPricing?.promoPrice ?? cardPromoPrice;
  const withVideoPromoPrice = tieredPricing?.withVideoPromoPrice ?? (effectivePromoPrice || '');
  const tanpaFotoPromoPrice = tieredPricing?.tanpaFotoPromoPrice ?? 'Rp 180.000';

  const variants: TemplateVariant[] | null = isMetatahCard
    ? [
        {
          label: 'Dengan Foto',
          previewUrl: defaultPreview,
          waTheme: `${name} (Dengan Foto)`,
          price: effectivePrice || 'Rp 300.000',
          promoPrice: effectivePromoPrice || 'Rp 200.000'
        },
        {
          label: 'Tanpa Foto',
          previewUrl: '/preview/lumiere-metatah-tanpa-foto',
          waTheme: `${name} (Tanpa Foto)`,
          price: effectivePrice || 'Rp 300.000',
          promoPrice: tanpaFotoPromoPrice
        }
      ]
    : isBgVideoCard
      ? [
          {
            label: 'Tanpa Video',
            previewUrl: `/preview/${normalizedKey}`,
            waTheme: `${name} (Tanpa Video)`,
            price: effectivePrice,
            promoPrice: effectivePromoPrice || '',
            ctaLabel: 'Lihat Demo'
          },
          {
            label: 'Dengan Video',
            previewUrl: `/preview/${normalizedKey}-with-video`,
            waTheme: `${name} (Dengan Video)`,
            price: effectivePrice,
            promoPrice: withVideoPromoPrice,
            ctaLabel: 'Lihat Demo + Video'
          }
        ]
      : null;

  return {
    key,
    name,
    category: resolveCategory({
      category: typeof rawCard.category === 'string' ? rawCard.category : null,
      key
    }),
    price: effectivePrice,
    promoPrice: effectivePromoPrice,
    image: (typeof rawCard.image === 'string' && rawCard.image) || imageMap[key] || imageMap[normalizedKey] || fallbackImage,
    hasVariants: Boolean(variants && variants.length > 0),
    variantsGroupLabel: isMetatahCard
      ? 'Pilihan varian foto'
      : isBgVideoCard
        ? 'Pilihan varian latar video'
        : undefined,
    variants
  };
}

const FLASH_SALE_TIERS: Record<number, number> = {
  150000: 99000,
  180000: 129000,
  200000: 149000,
  220000: 169000,
  250000: 199000,
  280000: 229000,
  300000: 249000
};

/** Fixed price tiers for /flash-sale; unknown prices fall back to ~34% off. */
function flashSalePrice(basePrice: string): string {
  const base = parsePrice(basePrice);
  const tier = FLASH_SALE_TIERS[base] ?? Math.round((base * 0.66) / 1000) * 1000;
  return formatRupiah(tier);
}

function applyFlashSalePromo(card: TemplateCard): TemplateCard {
  const basePrice = card.promoPrice || card.price;
  return {
    ...card,
    price: basePrice,
    promoPrice: flashSalePrice(basePrice),
    variants: card.variants
      ? card.variants.map((variant) => {
          const variantBasePrice = variant.promoPrice || variant.price;
          return { ...variant, price: variantBasePrice, promoPrice: flashSalePrice(variantBasePrice) };
        })
      : null
  };
}

function applyHalfPricePromo(card: TemplateCard): TemplateCard {
  const basePrice = card.promoPrice || card.price;
  const halfPromo = formatRupiah(Math.round(parsePrice(basePrice) / 2));
  return {
    ...card,
    price: basePrice,
    promoPrice: halfPromo,
    variants: card.variants
      ? card.variants.map((variant) => {
          const variantBasePrice = variant.promoPrice || variant.price;
          return {
            ...variant,
            price: variantBasePrice,
            promoPrice: formatRupiah(Math.round(parsePrice(variantBasePrice) / 2))
          };
        })
      : null
  };
}

/**
 * Normalizes platform template cards, guarantees fallback coverage for required
 * categories/keys, optionally applies special-deal half-price promos, and sorts
 * cards by price descending.
 */
export function buildHomeCatalog(
  settingsCards: Array<Record<string, unknown>> | undefined | null,
  imageMap: Record<string, string>,
  options?: { fallbackImage?: string; promoMode?: 'half-price' | 'flash-sale'; useLocalPricing?: boolean }
): TemplateCard[] {
  const fallbackImage = options?.fallbackImage || '';
  const useTieredPricing = options?.useLocalPricing !== false;
  const defaultCards = DEFAULT_TEMPLATE_ENTRIES.map((entry) =>
    normalizeCatalogCard(entry, imageMap, fallbackImage, useTieredPricing)
  );
  const sourceCards =
    Array.isArray(settingsCards) && settingsCards.length > 0
      ? settingsCards.map((entry) => normalizeCatalogCard(entry, imageMap, fallbackImage, useTieredPricing))
      : defaultCards;

  let cards = [...sourceCards];

  if (!cards.some((card) => card.category === 'metatah')) {
    cards.push(...defaultCards.filter((card) => card.category === 'metatah'));
  }

  for (const requiredKey of REQUIRED_CARD_KEYS) {
    if (!cards.some((card) => card.key === requiredKey)) {
      const fallback = defaultCards.find((card) => card.key === requiredKey);
      if (fallback) cards.push(fallback);
    }
  }

  if (options?.promoMode === 'flash-sale') {
    cards = cards.map(applyFlashSalePromo);
  } else if (options?.promoMode === 'half-price') {
    cards = cards.map(applyHalfPricePromo);
  }

  cards.sort(
    (a, b) =>
      parsePrice(b.price) - parsePrice(a.price) ||
      parsePrice(b.promoPrice) - parsePrice(a.promoPrice)
  );

  // Place Noir ahead of Air in the Pilih Tema grid without mutating remote platform settings.
  const airIdx = cards.findIndex((card) => card.key.trim().toLowerCase() === 'air');
  const noirIdx = cards.findIndex((card) => card.key.trim().toLowerCase() === 'noir');
  if (airIdx !== -1 && noirIdx !== -1 && airIdx < noirIdx) {
    [cards[airIdx], cards[noirIdx]] = [cards[noirIdx], cards[airIdx]];
  }

  return cards;
}

export function buildHomeJsonLd(params: {
  siteSettings: PlatformSettings;
  pageTitle: string;
  pageDescription: string;
  pageUrl: string;
  pageImage: string;
  faqs: readonly FaqItem[];
}) {
  const { siteSettings, pageTitle, pageDescription, pageUrl, pageImage, faqs } = params;
  const brandAlternates = [
    'Senada',
    'Senada ID',
    'Senada.id',
    'Undangan Senada',
    'Senada Undangan Digital',
    'Undangan Digital Senada',
    'Senada Bali',
    'Senadda',
    'Senadda ID',
    'Senadda.id',
    'Undangan Senadda'
  ];

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': 'https://senadda.id/#website',
        url: pageUrl,
        name: pageTitle,
        alternateName: brandAlternates,
        description: pageDescription,
        inLanguage: 'id-ID',
        publisher: { '@id': 'https://senadda.id/#organization' }
      },
      {
        '@type': 'ImageObject',
        '@id': 'https://senadda.id/#primaryimage',
        url: pageImage,
        contentUrl: pageImage,
        width: 1200,
        height: 630,
        caption: pageTitle
      },
      {
        '@type': 'WebPage',
        '@id': 'https://senadda.id/#webpage',
        url: pageUrl,
        name: pageTitle,
        description: pageDescription,
        inLanguage: 'id-ID',
        isPartOf: { '@id': 'https://senadda.id/#website' },
        about: { '@id': 'https://senadda.id/#localbusiness' },
        primaryImageOfPage: { '@id': 'https://senadda.id/#primaryimage' },
        thumbnailUrl: pageImage
      },
      {
        '@type': 'Organization',
        '@id': 'https://senadda.id/#organization',
        name: 'Senadda',
        alternateName: brandAlternates.filter((name) => name !== 'Senadda' && name !== 'Senadda.id'),
        url: pageUrl,
        logo: 'https://senadda.id/logo.jpg',
        sameAs: [
          ...new Set(
            [
              'https://www.instagram.com/senadda.id',
              siteSettings.instagram_url,
              siteSettings.tiktok_url,
              siteSettings.facebook_url
            ].filter(Boolean)
          )
        ]
      },
      {
        '@type': ['LocalBusiness', 'ProfessionalService'],
        '@id': 'https://senadda.id/#localbusiness',
        name: 'Senadda - Undangan Pernikahan Digital Bali',
        alternateName: [
          ...brandAlternates,
          'Undangan Senada Bali',
          'Senadda Undangan Bali',
          'Senadda Digital Invitation',
          'Undangan Digital Bali Senadda'
        ],
        url: pageUrl,
        logo: 'https://senadda.id/logo.jpg',
        image: pageImage,
        description:
          'Jasa dan platform pembuatan undangan digital simple, clean, dan minimalis di Bali untuk pernikahan, pawiwahan adat Bali, serta upacara metatah/mepandes.',
        telephone: siteSettings.whatsapp_url
          ? siteSettings.whatsapp_url.replace(/[^0-9+]/g, '')
          : '+6288236262247',
        priceRange: 'Rp 150.000 - Rp 450.000',
        currenciesAccepted: 'IDR',
        paymentAccepted: 'Bank Transfer, QRIS, Bank BPD Bali, BCA, Mandiri, BRI, BNI',
        openingHoursSpecification: [
          {
            '@type': 'OpeningHoursSpecification',
            dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
            opens: '08:00',
            closes: '21:00'
          }
        ],
        hasOfferCatalog: {
          '@type': 'OfferCatalog',
          name: 'Koleksi Layanan Undangan Digital Bali',
          itemListElement: [
            {
              '@type': 'Offer',
              itemOffered: {
                '@type': 'Service',
                name: 'Undangan Pernikahan Digital Bali',
                description:
                  'Layanan pembuatan undangan pernikahan digital modern dan luxury dengan fitur RSVP WhatsApp dan musik latar.'
              }
            },
            {
              '@type': 'Offer',
              itemOffered: {
                '@type': 'Service',
                name: 'Undangan Pawiwahan Adat Hindu Bali',
                description:
                  'Undangan digital bernuansa adat Bali lengkap dengan salam Om Swastyastu, sloka Bhagawad Gita, peta pura/banjar, dan amplop Bank BPD Bali.'
              }
            },
            {
              '@type': 'Offer',
              itemOffered: {
                '@type': 'Service',
                name: 'Undangan Upacara Metatah / Mepandes Bali',
                description:
                  'Koleksi khusus upacara Manusa Yadnya potong gigi khas Bali yang sakral, clean, dan minimalis.'
              }
            }
          ]
        },
        address: {
          '@type': 'PostalAddress',
          addressLocality: 'Denpasar',
          addressRegion: 'Bali',
          addressCountry: 'ID'
        },
        geo: {
          '@type': 'GeoCoordinates',
          latitude: -8.670458,
          longitude: 115.212629
        },
        areaServed: [
          { '@type': 'AdministrativeArea', name: 'Bali' },
          { '@type': 'AdministrativeArea', name: 'Denpasar' },
          { '@type': 'AdministrativeArea', name: 'Badung' },
          { '@type': 'AdministrativeArea', name: 'Gianyar' },
          { '@type': 'AdministrativeArea', name: 'Tabanan' },
          { '@type': 'Country', name: 'Indonesia' }
        ],
        knowsAbout: [
          'Senada',
          'Senada ID',
          'Undangan Senada',
          'Senada Undangan Digital',
          'Undangan Digital Senada',
          'Senada Bali',
          'Senadda',
          'Senadda ID',
          'Undangan Senadda',
          'Undangan Bali',
          'Undangan Digital Bali',
          'Jasa Undangan Digital Bali',
          'Undangan Digital Denpasar',
          'Undangan Digital Badung',
          'Undangan Digital Gianyar',
          'Senadda Undangan Digital',
          'Undangan Digital',
          'Undangan Pernikahan',
          'Undangan Pernikahan Bali',
          'Undangan Pawiwahan Bali',
          'Undangan Metatah Bali',
          'Undangan Mepandes Bali',
          'RSVP Online',
          'Website Pernikahan'
        ]
      },
      {
        '@type': 'FAQPage',
        '@id': 'https://senadda.id/#faq',
        mainEntity: faqs.map((item) => ({
          '@type': 'Question',
          name: item.q,
          acceptedAnswer: {
            '@type': 'Answer',
            text: item.a.replace(/<[^>]+>/g, '')
          }
        }))
      }
    ]
  };
}
