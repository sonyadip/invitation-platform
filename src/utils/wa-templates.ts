export type WaTemplateReligion = 'auto' | 'hindu' | 'kristen' | 'islam' | 'umum';
export type ResolvedWaTemplateReligion = Exclude<WaTemplateReligion, 'auto'>;

export interface WaTemplateSet {
  Formal: string;
  Teman: string;
  Keluarga: string;
}

export interface WaTemplateContext {
  religion?: string | null;
  template?: string | null;
  verse?: string | null;
  verseSource?: string | null;
  secondVerse?: string | null;
  secondVerseSource?: string | null;
  events?: Array<{ event_name?: string | null; name?: string | null } | null> | null;
}

const VALID_RELIGIONS: readonly ResolvedWaTemplateReligion[] = ['hindu', 'kristen', 'islam', 'umum'];

const CHRISTIAN_RE =
  /\b(matius|korintus|filipi|efesus|filemon|yohanes|mazmur|pengkhotbah|amsal|kejadian|kidung\s*agung|alkitab|pemberkatan|holy\s*matrimony|gereja|shalom|kristus|1\s*corinthians|ecclesiastes|genesis|psalm|ephesians|colossians|galatians)\b|tuhan\s*memberkati|kasih\s*karunia/i;
const ISLAM_RE =
  /\b(ar[\s-]*rum|an[\s-]*nisa|yasin|al[\s-]*qur['’]?an|quran|hadits|hadis|akad\s*nikah|walimatul\s*ursy|walimah|assalamu['’]?alaikum|bismillah|insya\s*allah|subhanallah|masya\s*allah)\b/i;
const HINDU_RE =
  /\b(rgveda|rigveda|veda|yajurveda|yajur\s*veda|dharmasastra|bhagavad\s*gita|bhagawad|atharvaveda|manava|manusa\s*yadnya|pawiwahan|metatah|mepandes|ngidih|sulinggih|balinese)\b|om\s*swastyastu|ida\s*sang\s*hyang/i;

const METATAH_TEMPLATES: WaTemplateSet = {
  Formal: `Om Swastyastu,

Kepada Yth. *[NAMA]*,

Atas Asung Kertha Wara Nugraha Ida Sang Hyang Widhi Wasa/Tuhan Yang Maha Esa, kami sekeluarga bermaksud mengundang Bapak/Ibu/Saudara/i untuk hadir dan memberikan doa restu pada Upacara Manusa Yadnya (Mepandes / Metatah / Potong Gigi) putra-putri kami.

Detail acara dan lokasi dapat dilihat melalui tautan undangan berikut:
[LINK]

Merupakan suatu kehormatan dan kebahagiaan bagi kami sekeluarga apabila Bapak/Ibu/Saudara/i berkenan hadir.

Om Shanti, Shanti, Shanti, Om.`,
  Teman: `Om Swastyastu,

Halo *[NAMA]*!

Semoga kabarmu baik ya. Kami sekeluarga ingin mengundang kamu untuk hadir dan memberikan doa restu pada Upacara Mepandes / Metatah (Potong Gigi) putra-putri kami.

Cek detail acaranya melalui tautan ini:
[LINK]

Kehadiran dan doa restumu sangat berarti bagi kami. Ditunggu kedatangannya ya!

Om Shanti, Shanti, Shanti, Om.`,
  Keluarga: `Om Swastyastu,

Kepada Yth. *[NAMA]*, keluarga besar yang kami cintai.

Atas Asung Kertha Wara Nugraha Ida Sang Hyang Widhi Wasa, kami sekeluarga bermaksud mengundang Bapak/Ibu/Keluarga untuk hadir dan memberikan doa restu pada Upacara Manusa Yadnya (Mepandes / Metatah) putra-putri kami.

Detail acara dapat dilihat melalui tautan undangan berikut:
[LINK]

Merupakan suatu kehormatan dan kebahagiaan bagi kami sekeluarga apabila Bapak/Ibu/Keluarga berkenan hadir untuk memberikan doa restu.

Om Shanti, Shanti, Shanti, Om.`
};

const WEDDING_TEMPLATES_BY_RELIGION: Record<ResolvedWaTemplateReligion, WaTemplateSet> = {
  hindu: {
    Formal: `Om Swastyastu,

Kepada Yth. *[NAMA]*,

Atas Asung Kertha Wara Nugraha Ida Sang Hyang Widhi Wasa/Tuhan Yang Maha Esa, kami bermaksud mengundang Bapak/Ibu/Saudara/i untuk hadir dan memberikan doa restu pada acara pawiwahan (pernikahan) kami.

Detail acara dan lokasi dapat dilihat melalui tautan undangan berikut:
[LINK]

Merupakan suatu kehormatan dan kebahagiaan bagi kami apabila Bapak/Ibu/Saudara/i berkenan hadir.

Om Shanti, Shanti, Shanti, Om.`,
    Teman: `Om Swastyastu,

Halo *[NAMA]*!

Semoga kabarmu baik ya. Kami ingin mengundang kamu untuk hadir di acara pawiwahan (pernikahan) kami.

Cek detail acaranya melalui tautan ini:
[LINK]

Kehadiranmu bakal jadi kado terindah buat kami. Ditunggu kedatangannya ya!

Om Shanti, Shanti, Shanti, Om.`,
    Keluarga: `Om Swastyastu,

Kepada Yth. *[NAMA]*, keluarga besar yang kami cintai.

Atas Asung Kertha Wara Nugraha Ida Sang Hyang Widhi Wasa, kami bermaksud mengundang Bapak/Ibu/Keluarga untuk hadir pada acara pawiwahan (pernikahan) kami.

Detail acara dapat dilihat melalui tautan undangan berikut:
[LINK]

Merupakan suatu kehormatan dan kebahagiaan bagi kami apabila Bapak/Ibu/Keluarga berkenan hadir untuk memberikan doa restu.

Om Shanti, Shanti, Shanti, Om.`
  },
  kristen: {
    Formal: `Shalom / Salam Sejahtera,

Kepada Yth. *[NAMA]*,

Dengan penuh ucapan syukur atas berkat dan kasih karunia Tuhan Yang Maha Esa, kami bermaksud mengundang Bapak/Ibu/Saudara/i untuk hadir dan memberikan doa restu pada acara pemberkatan dan resepsi pernikahan kami.

Detail acara dan lokasi dapat dilihat melalui tautan undangan berikut:
[LINK]

Merupakan suatu kehormatan dan kebahagiaan bagi kami apabila Bapak/Ibu/Saudara/i berkenan hadir.

Tuhan memberkati.`,
    Teman: `Shalom / Halo *[NAMA]*!

Semoga kabarmu selalu dalam berkat dan penyertaan Tuhan ya. Kami ingin mengundang kamu untuk hadir di acara pemberkatan dan resepsi pernikahan kami.

Cek detail acaranya melalui tautan ini:
[LINK]

Kehadiran dan doa restumu bakal jadi sukacita besar buat kami. Ditunggu kedatangannya ya!`,
    Keluarga: `Shalom / Salam Sejahtera,

Kepada Yth. *[NAMA]*, keluarga besar yang kami kasihi.

Dengan mengucap syukur atas kasih karunia Tuhan Yang Maha Esa, kami bermaksud mengundang Bapak/Ibu/Keluarga untuk hadir dan memberikan doa restu pada acara pemberkatan dan resepsi pernikahan kami.

Detail acara dapat dilihat melalui tautan undangan berikut:
[LINK]

Merupakan suatu kehormatan dan kebahagiaan bagi kami apabila Bapak/Ibu/Keluarga berkenan hadir.

Tuhan memberkati.`
  },
  islam: {
    Formal: `Assalamu'alaikum Warahmatullahi Wabarakatuh,

Kepada Yth. *[NAMA]*,

Dengan memohon rahmat dan ridho Allah SWT, kami bermaksud mengundang Bapak/Ibu/Saudara/i untuk hadir dan memberikan doa restu pada acara akad nikah dan resepsi pernikahan kami.

Detail acara dan lokasi dapat dilihat melalui tautan undangan berikut:
[LINK]

Merupakan suatu kehormatan dan kebahagiaan bagi kami apabila Bapak/Ibu/Saudara/i berkenan hadir.

Wassalamu'alaikum Warahmatullahi Wabarakatuh.`,
    Teman: `Assalamu'alaikum *[NAMA]*!

Semoga kabarmu selalu sehat dan dalam lindungan Allah SWT ya. Kami ingin mengundang kamu untuk hadir dan memberikan doa restu di acara pernikahan kami.

Cek detail acaranya melalui tautan ini:
[LINK]

Kehadiranmu bakal jadi kado terindah buat kami. Ditunggu kedatangannya ya!

Wassalamu'alaikum.`,
    Keluarga: `Assalamu'alaikum Warahmatullahi Wabarakatuh,

Kepada Yth. *[NAMA]*, keluarga besar yang kami cintai.

Dengan memohon rahmat dan ridho Allah SWT, kami bermaksud mengundang Bapak/Ibu/Keluarga untuk hadir dan memberikan doa restu pada acara pernikahan kami.

Detail acara dapat dilihat melalui tautan undangan berikut:
[LINK]

Merupakan suatu kehormatan dan kebahagiaan bagi kami apabila Bapak/Ibu/Keluarga berkenan hadir untuk memberikan doa restu.

Wassalamu'alaikum Warahmatullahi Wabarakatuh.`
  },
  umum: {
    Formal: `Salam Sejahtera,

Kepada Yth. *[NAMA]*,

Dengan penuh rasa syukur, kami bermaksud mengundang Bapak/Ibu/Saudara/i untuk hadir dan memberikan doa restu pada acara pernikahan kami.

Detail acara dan lokasi dapat dilihat melalui tautan undangan berikut:
[LINK]

Merupakan suatu kehormatan dan kebahagiaan bagi kami apabila Bapak/Ibu/Saudara/i berkenan hadir.

Terima kasih.`,
    Teman: `Halo *[NAMA]*!

Semoga kabarmu selalu baik ya. Kami ingin mengundang kamu untuk hadir dan berbagi kebahagiaan di acara pernikahan kami.

Cek detail acaranya melalui tautan ini:
[LINK]

Kehadiran dan doa restumu sangat berarti buat kami. Ditunggu kedatangannya ya!`,
    Keluarga: `Salam Sejahtera,

Kepada Yth. *[NAMA]*, keluarga besar yang kami cintai.

Dengan penuh rasa syukur, kami bermaksud mengundang Bapak/Ibu/Keluarga untuk hadir dan memberikan doa restu pada acara pernikahan kami.

Detail acara dapat dilihat melalui tautan undangan berikut:
[LINK]

Merupakan suatu kehormatan dan kebahagiaan bagi kami apabila Bapak/Ibu/Keluarga berkenan hadir untuk memberikan doa restu.

Terima kasih.`
  }
};

export function normalizeWaTemplateReligion(raw?: string | null): WaTemplateReligion {
  const val = String(raw || '').trim().toLowerCase();
  if ((VALID_RELIGIONS as readonly string[]).includes(val)) {
    return val as ResolvedWaTemplateReligion;
  }
  return 'auto';
}

export function detectWaTemplateReligion(ctx: WaTemplateContext): ResolvedWaTemplateReligion {
  const explicit = normalizeWaTemplateReligion(ctx.religion);
  if (explicit !== 'auto') return explicit;

  const eventNames = (ctx.events || [])
    .map((ev) => String(ev?.event_name || ev?.name || '').trim())
    .filter(Boolean);
  const corpus = [
    ctx.template,
    ctx.verse,
    ctx.verseSource,
    ctx.secondVerse,
    ctx.secondVerseSource,
    ...eventNames
  ]
    .filter(Boolean)
    .join(' ');

  if (CHRISTIAN_RE.test(corpus)) return 'kristen';
  if (ISLAM_RE.test(corpus)) return 'islam';
  if (HINDU_RE.test(corpus)) return 'hindu';
  return 'umum';
}

export function buildDefaultWaTemplates(ctx: WaTemplateContext = {}): WaTemplateSet {
  const resolved = detectWaTemplateReligion(ctx);
  const isMetatah = Boolean(String(ctx.template || '').toLowerCase().includes('metatah'));
  if (isMetatah && resolved === 'hindu') {
    return { ...METATAH_TEMPLATES };
  }
  return { ...WEDDING_TEMPLATES_BY_RELIGION[resolved] };
}

export function hasCustomWaTemplates(raw?: Record<string, any> | null): boolean {
  if (!raw || typeof raw !== 'object') return false;
  return (['Formal', 'Teman', 'Keluarga'] as const).some(
    (key) => typeof raw[key] === 'string' && raw[key].trim().length > 0
  );
}

export function resolveWaTemplates(
  raw: Record<string, any> | null | undefined,
  ctx: WaTemplateContext = {}
): WaTemplateSet {
  const defaults = buildDefaultWaTemplates(ctx);
  const source = raw && typeof raw === 'object' ? raw : {};
  return {
    Formal: typeof source.Formal === 'string' && source.Formal.trim() ? source.Formal : defaults.Formal,
    Teman: typeof source.Teman === 'string' && source.Teman.trim() ? source.Teman : defaults.Teman,
    Keluarga: typeof source.Keluarga === 'string' && source.Keluarga.trim() ? source.Keluarga : defaults.Keluarga
  };
}
