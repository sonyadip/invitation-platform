import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { getSupabaseAdmin } from '../src/lib/supabase-admin';
import {
  createAdminInvitation,
  getAdminInvitationBySlug,
  listAdminInvitations,
  patchAdminInvitation
} from '../src/services/admin-api';
import { findSupabaseStorageUrl } from '../src/services/r2-storage';
import { generateSetupToken } from '../src/utils/token';
import { stripCoverFromSliderImages } from '../src/utils/template-helpers';
import { classifyLiveImpactFiles } from './hooks/guard.mjs';
import { getBoolFlag, getStringFlag, loadProjectEnv, parseCliArgs } from './lib/cli';

const SUPABASE_PUBLIC_STORAGE_RE = /https?:\/\/[^/\s"'`]+\.supabase\.co\/storage\/v1\/object\/public\/[^\s"'`<)]+/gi;
const MEDIA_R2_RE = /https?:\/\/media\.senadda\.id\/[^\s"'`<)]+/gi;

function printUsage(): void {
  console.log(`Usage:
  npx tsx tools/client-ops.ts snapshot <slug> [--out <file>]
  npx tsx tools/client-ops.ts create --file <payload.json> [--actor <name>] [--note <text>]
  npx tsx tools/client-ops.ts patch <slug> --file <patch.json> [--actor <name>] [--note <text>] [--no-backup]
  npx tsx tools/client-ops.ts rollback <slug> --backup <backup.json> [--actor <name>]
  npx tsx tools/client-ops.ts wa-handoff <slug> [--client <name>] [--note <text>] [--base-url https://senadda.id]
  npx tsx tools/client-ops.ts check-impact [--files path1,path2]
  npx tsx tools/client-ops.ts audit-live [--slug <slug>] [--base-url https://senadda.id] [--include-assets]`);
}

function timestampSlug(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}` +
    `-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  );
}

export function buildWaHandoffMessage(params: {
  slug: string;
  setupToken: string;
  clientName?: string;
  baseUrl?: string;
  note?: string;
}): string {
  const baseUrl = (params.baseUrl || 'https://senadda.id').replace(/\/+$/, '');
  const greetingName = params.clientName?.trim() ? ` ${params.clientName.trim()}` : '';
  const invitationUrl = `${baseUrl}/${params.slug}`;
  const setupUrl = `${baseUrl}/setup?token=${params.setupToken}`;
  const loginUrl = `${baseUrl}/login`;

  const noteBlock = params.note?.trim()
    ? `\n\n📝 *Catatan Penyesuaian / Perlu Dicek:*\n${params.note.trim()}`
    : '';

  return [
    `Halo kak${greetingName},`,
    `Undangan digitalnya sudah selesai yaa`,
    '',
    `🔗 *Link Undangan:*`,
    invitationUrl,
    '',
    `Boleh dibantu cek dulu detail nama, orang tua, jadwal acara, Google Maps, foto gallery, lagu, sampai rekeningnya ya kak. Kalau ada yang perlu direvisi, langsung kabari saja 🙏${noteBlock}`,
    '',
    `━━━━━━━━━━━━━━━━━━`,
    '',
    `💌 *Cara Isi Nama Tamu (Manual):*`,
    `Cukup tambahkan *?to=Nama+Tamu* di ujung link (spasi diganti tanda *+*).`,
    '',
    `Contoh:`,
    `• ${invitationUrl}?to=Wayan`,
    `• ${invitationUrl}?to=Putu+Ayu+dan+Partner`,
    '',
    `━━━━━━━━━━━━━━━━━━`,
    '',
    `🔐 *Akses Dashboard:*`,
    `Biar lebih praktis sebar ke banyak tamu dan jumlahnya tercatat, silakan klaim dashboard melalui link berikut *(berlaku 24 jam, cukup buat password saja — username: *${params.slug}*)*:`,
    '',
    setupUrl,
    '',
    `*( Untuk login ulang nanti, bisa masuk lewat ${loginUrl} )*`,
    '',
    `📊 *Fungsi Dashboard:*`,
    `• 📤 *Kirim Undangan:* tambah atau import daftar tamu, otomatis bikin link & template chat WA siap kirim, sekaligus pantau tamu yang sudah/belum buka undangan.`,
    `• ✉️ *RSVP & Ucapan:* cek rekap konfirmasi kehadiran (Hadir/Ragu/Tidak Hadir), jumlah pax, dan doa restu yang masuk.`,
    '',
    `━━━━━━━━━━━━━━━━━━`,
    '',
    `Selamat mencoba ya kak, kabari kalau butuh bantuan apa pun 😊✨`
  ].join('\n');
}

function readJsonFile(filePath: string): Record<string, any> {
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`JSON file not found: ${resolved}`);
  }
  const parsed = JSON.parse(fs.readFileSync(resolved, 'utf8'));
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`JSON root in ${resolved} must be an object.`);
  }
  return parsed as Record<string, any>;
}

function enforcePayloadStandards(payload: Record<string, any>): string[] {
  const warnings: string[] = [];
  const supaHit = findSupabaseStorageUrl(payload);
  if (supaHit) {
    throw new Error(`Blocked Supabase Storage URL (${supaHit}). Upload to Cloudflare R2 first.`);
  }

  const assets = (payload.assets || payload.themeConfig?.assets || payload.settings?.themeConfig?.assets) as
    | Record<string, any>
    | undefined;
  if (assets && typeof assets === 'object') {
    const coverCandidates = [assets.coverImage, assets.heroImage].filter(Boolean);
    if (coverCandidates.length > 0 && Array.isArray(assets.sliderImages)) {
      const cleaned = stripCoverFromSliderImages(assets.sliderImages, coverCandidates);
      if (cleaned.length !== assets.sliderImages.length) {
        assets.sliderImages = cleaned;
        warnings.push('Stripped coverImage/heroImage from assets.sliderImages per Senadda slider policy.');
      }
    }
    if (coverCandidates.length > 0 && Array.isArray(assets.bgSliderImages)) {
      const cleaned = stripCoverFromSliderImages(assets.bgSliderImages, coverCandidates);
      if (cleaned.length !== assets.bgSliderImages.length) {
        assets.bgSliderImages = cleaned;
        warnings.push('Stripped coverImage/heroImage from assets.bgSliderImages per Senadda slider policy.');
      }
    }
  }

  const templateKey = String(payload.template || payload.wedding?.template || '').toLowerCase();
  const gallery = payload.galleryImageUrls || payload.gallery_image_urls || payload.gallery;
  if (templateKey === 'nocturne' && Array.isArray(gallery) && gallery.length > 8) {
    warnings.push(`Nocturne gallery has ${gallery.length} items; standard policy recommends max 8 curated photos in gallery-grid and extras in assets.sliderImages.`);
  }

  return warnings;
}

async function saveBackupSnapshot(slug: string, customOut?: string): Promise<string> {
  const adminSupabase = await getSupabaseAdmin(process.env);
  const current = await getAdminInvitationBySlug(adminSupabase, slug);
  const targetPath = path.resolve(
    customOut || path.join('db', 'backups', `${slug}-${timestampSlug()}.json`)
  );
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(
    targetPath,
    JSON.stringify({ capturedAt: new Date().toISOString(), ...current }, null, 2),
    'utf8'
  );
  return targetPath;
}

function buildRollbackPayloadFromSnapshot(snapshot: Record<string, any>): Record<string, any> {
  const w = snapshot.wedding || {};
  const s = snapshot.settings || {};
  const events = Array.isArray(snapshot.events) ? snapshot.events : [];
  const gifts = Array.isArray(snapshot.gifts) ? snapshot.gifts : [];
  const gallery = Array.isArray(snapshot.gallery) ? snapshot.gallery : [];

  return {
    wedding: {
      bride_name: w.bride_name,
      groom_name: w.groom_name,
      bride_full_name: w.bride_full_name,
      groom_full_name: w.groom_full_name,
      template: w.template,
      status: w.status,
      wedding_date: w.wedding_date,
      venue_name: w.venue_name,
      venue_address: w.venue_address,
      maps_url: w.maps_url,
      music_url: w.music_url,
      story: w.story ?? [],
      purchase_price: w.purchase_price ?? null,
      acquisition_channel: w.acquisition_channel ?? null,
      acquisition_platform: w.acquisition_platform ?? null,
      fg_partner_id: w.fg_partner_id ?? null,
      fg_commission: w.fg_commission ?? null,
      acquisition_campaign: w.acquisition_campaign ?? null
    },
    settings: {
      rsvp_enabled: s.rsvp_enabled,
      music_enabled: s.music_enabled,
      music_autoplay: s.music_autoplay,
      countdown_enabled: s.countdown_enabled,
      gallery_enabled: s.gallery_enabled,
      wishes_enabled: s.wishes_enabled,
      gift_enabled: s.gift_enabled,
      share_enabled: s.share_enabled,
      view_counter_enabled: s.view_counter_enabled,
      maintenance_mode: s.maintenance_mode,
      password_protection_enabled: s.password_protection_enabled,
      double_event_enabled: s.double_event_enabled,
      private_guest_only: s.private_guest_only,
      access_password: s.access_password ?? null,
      expiration_date: s.expiration_date ?? null,
      sections: s.sections || {},
      theme_config: s.theme_config || {},
      wa_templates: s.wa_templates ?? null
    },
    events: events.map((ev: any) => ({
      name: ev.event_name,
      date: ev.event_date,
      startTime: ev.start_time,
      endTime: ev.end_time || 'Selesai',
      venueName: ev.venue_name || '',
      venueAddress: ev.venue_address,
      mapsUrl: ev.maps_url || ''
    })),
    gifts: gifts.map((g: any) => ({
      bankName: g.bank_name,
      accountNumber: g.account_number || '',
      accountName: g.account_name,
      qrisUrl: g.qris_url || null
    })),
    galleryImageUrls: gallery.map((item: any) => item.image_url).filter(Boolean),
    revisionTitle: `Rollback from ${snapshot.capturedAt || 'backup'}`,
    revisionNote: 'Restored via tools/client-ops.ts rollback'
  };
}

async function cmdSnapshot(parsed: ReturnType<typeof parseCliArgs>): Promise<void> {
  const slug = parsed.positionals[0];
  if (!slug) throw new Error('Usage: snapshot <slug> [--out <file>]');
  const out = getStringFlag(parsed, 'out');
  const saved = await saveBackupSnapshot(slug, out || undefined);
  console.log(JSON.stringify({ ok: true, slug, backupPath: saved }, null, 2));
}

async function cmdCreate(parsed: ReturnType<typeof parseCliArgs>): Promise<void> {
  const file = getStringFlag(parsed, 'file');
  if (!file) throw new Error('Usage: create --file <payload.json>');
  const payload = readJsonFile(file);
  const warnings = enforcePayloadStandards(payload);

  const actor = getStringFlag(parsed, 'actor', 'cli:client-ops');
  const note = getStringFlag(parsed, 'note');
  if (note && !payload.revisionNote) payload.revisionNote = note;

  const adminSupabase = await getSupabaseAdmin(process.env);
  const result = await createAdminInvitation(adminSupabase, payload, actor, process.env);
  const token = await generateSetupToken(result.slug, 24);
  const clientName = String(payload.brideName || payload.wedding?.brideName || '').trim();
  const waMessage = buildWaHandoffMessage({
    slug: result.slug,
    setupToken: token,
    clientName
  });

  console.log(
    JSON.stringify(
      {
        ok: true,
        warnings,
        result,
        waHandoffMessage: waMessage
      },
      null,
      2
    )
  );
}

async function cmdPatch(parsed: ReturnType<typeof parseCliArgs>): Promise<void> {
  const slug = parsed.positionals[0];
  const file = getStringFlag(parsed, 'file');
  if (!slug || !file) throw new Error('Usage: patch <slug> --file <patch.json>');

  const payload = readJsonFile(file);
  const warnings = enforcePayloadStandards(payload);
  const noBackup = getBoolFlag(parsed, 'no-backup');
  const backupPath = noBackup ? null : await saveBackupSnapshot(slug);

  const actor = getStringFlag(parsed, 'actor', 'cli:client-ops');
  const note = getStringFlag(parsed, 'note');
  if (note && !payload.revisionNote) payload.revisionNote = note;

  const adminSupabase = await getSupabaseAdmin(process.env);
  const updated = await patchAdminInvitation(adminSupabase, slug, payload, actor, process.env);
  const isPublished = updated.wedding?.status === 'published';
  const liveNotice = isPublished
    ? `Updated published invitation '${updated.wedding?.slug || slug}' directly on shared DB (backup: ${backupPath || 'skipped'}).`
    : null;

  console.log(
    JSON.stringify(
      {
        ok: true,
        slug: updated.wedding?.slug || slug,
        status: updated.wedding?.status || null,
        liveNotice,
        backupPath,
        revisionId: updated.revisionId,
        warnings
      },
      null,
      2
    )
  );
}

async function cmdRollback(parsed: ReturnType<typeof parseCliArgs>): Promise<void> {
  const slug = parsed.positionals[0];
  const backupFile = getStringFlag(parsed, 'backup');
  if (!slug || !backupFile) throw new Error('Usage: rollback <slug> --backup <backup.json>');

  const snapshot = readJsonFile(backupFile);
  if (snapshot.wedding?.slug && snapshot.wedding.slug !== slug) {
    throw new Error(`Snapshot slug "${snapshot.wedding.slug}" does not match target "${slug}".`);
  }

  const safetyBackup = await saveBackupSnapshot(slug);
  const payload = buildRollbackPayloadFromSnapshot(snapshot);
  const actor = getStringFlag(parsed, 'actor', 'cli:client-ops-rollback');
  const adminSupabase = await getSupabaseAdmin(process.env);
  const updated = await patchAdminInvitation(adminSupabase, slug, payload, actor, process.env);

  console.log(
    JSON.stringify(
      {
        ok: true,
        slug,
        restoredFrom: path.resolve(backupFile),
        preRollbackSafetyBackup: safetyBackup,
        revisionId: updated.revisionId
      },
      null,
      2
    )
  );
}

async function cmdWaHandoff(parsed: ReturnType<typeof parseCliArgs>): Promise<void> {
  const slug = parsed.positionals[0];
  if (!slug) throw new Error('Usage: wa-handoff <slug> [--client <name>] [--note <text>]');

  const adminSupabase = await getSupabaseAdmin(process.env);
  const record = await getAdminInvitationBySlug(adminSupabase, slug);
  const token = await generateSetupToken(record.wedding.slug, 24);
  const msg = buildWaHandoffMessage({
    slug: record.wedding.slug,
    setupToken: token,
    clientName: getStringFlag(parsed, 'client') || String((record.wedding as any).bride_name || ''),
    baseUrl: getStringFlag(parsed, 'base-url', 'https://senadda.id'),
    note: getStringFlag(parsed, 'note')
  });

  console.log(msg);
}

async function cmdAuditLive(parsed: ReturnType<typeof parseCliArgs>): Promise<void> {
  const baseUrl = getStringFlag(parsed, 'base-url', 'https://senadda.id').replace(/\/+$/, '');
  const singleSlug = getStringFlag(parsed, 'slug');
  const includeAssets = getBoolFlag(parsed, 'include-assets');

  let slugs: string[] = [];
  if (singleSlug) {
    slugs = [singleSlug];
  } else {
    const adminSupabase = await getSupabaseAdmin(process.env);
    const items = await listAdminInvitations(adminSupabase, { status: 'published', limit: 200 });
    slugs = items.map((item) => item.slug).filter(Boolean);
  }

  const results: Array<{
    slug: string;
    url: string;
    status: number;
    supabaseStorageHits: string[];
    brokenAssets: string[];
    ok: boolean;
  }> = [];

  for (const slug of slugs) {
    const targetUrl = `${baseUrl}/${slug}`;
    let status = 0;
    let html = '';
    const brokenAssets: string[] = [];
    let supabaseStorageHits: string[] = [];

    try {
      const res = await fetch(targetUrl, { redirect: 'follow' });
      status = res.status;
      html = await res.text();
      supabaseStorageHits = Array.from(new Set(html.match(SUPABASE_PUBLIC_STORAGE_RE) || []));

      if (includeAssets && status === 200) {
        const assetUrls = Array.from(new Set(html.match(MEDIA_R2_RE) || [])).slice(0, 30);
        await Promise.all(
          assetUrls.map(async (assetUrl) => {
            try {
              const aRes = await fetch(assetUrl, { method: 'HEAD' });
              if (!aRes.ok) brokenAssets.push(`${aRes.status}:${assetUrl}`);
            } catch {
              brokenAssets.push(`ERR:${assetUrl}`);
            }
          })
        );
      }
    } catch {
      status = 0;
    }

    const ok = status === 200 && supabaseStorageHits.length === 0 && brokenAssets.length === 0;
    results.push({ slug, url: targetUrl, status, supabaseStorageHits, brokenAssets, ok });
  }

  const failures = results.filter((r) => !r.ok);
  console.log(
    JSON.stringify(
      {
        baseUrl,
        checked: results.length,
        passed: results.length - failures.length,
        failed: failures.length,
        results
      },
      null,
      2
    )
  );

  if (failures.length > 0) {
    process.exit(1);
  }
}

async function cmdCheckImpact(parsed: ReturnType<typeof parseCliArgs>): Promise<void> {
  const filesArg = getStringFlag(parsed, 'files');
  let changedFiles: string[] = [];

  if (filesArg) {
    changedFiles = filesArg.split(',').map((s) => s.trim()).filter(Boolean);
  } else {
    const out = execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' });
    changedFiles = out
      .split(/\r?\n/)
      .filter((line) => line.length > 3)
      .map((line) => line.slice(3).replace(/^.* -> /, '').trim());
  }

  const liveImpactFiles = classifyLiveImpactFiles(changedFiles);
  const touchedTemplates = Array.from(
    new Set(
      liveImpactFiles
        .map((f) => f.match(/^src\/templates\/([^/]+)\//i)?.[1])
        .filter((t): t is string => Boolean(t))
    )
  );

  let activePublished: Array<{ slug: string; template: string }> = [];
  if (liveImpactFiles.length > 0) {
    try {
      const adminSupabase = await getSupabaseAdmin(process.env);
      const items = await listAdminInvitations(adminSupabase, { status: 'published', limit: 200 });
      activePublished = items
        .map((item) => ({ slug: item.slug, template: item.template }))
        .filter((item) => touchedTemplates.length === 0 || touchedTemplates.includes(item.template));
    } catch {
      // Ignore offline/missing-env gracefully so check-impact still warns locally.
    }
  }

  const warning =
    liveImpactFiles.length > 0
      ? `LIVE-IMPACT WARNING: ${liveImpactFiles.length} shared/template/feature file(s) changed. Confirm opt-in backward compatibility before pushing to live.`
      : null;

  console.log(
    JSON.stringify(
      {
        hasLiveImpact: liveImpactFiles.length > 0,
        warning,
        liveImpactFiles,
        touchedTemplates,
        potentiallyAffectedPublishedCount: activePublished.length,
        potentiallyAffectedPublished: activePublished.slice(0, 25)
      },
      null,
      2
    )
  );
}

async function main(): Promise<void> {
  loadProjectEnv();
  const subcommand = process.argv[2];
  const parsed = parseCliArgs(process.argv.slice(3));

  switch (subcommand) {
    case 'snapshot':
      await cmdSnapshot(parsed);
      break;
    case 'create':
      await cmdCreate(parsed);
      break;
    case 'patch':
      await cmdPatch(parsed);
      break;
    case 'rollback':
      await cmdRollback(parsed);
      break;
    case 'wa-handoff':
      await cmdWaHandoff(parsed);
      break;
    case 'check-impact':
      await cmdCheckImpact(parsed);
      break;
    case 'audit-live':
      await cmdAuditLive(parsed);
      break;
    case '--help':
    case '-h':
    case undefined:
      printUsage();
      break;
    default:
      throw new Error(`Unknown subcommand "${subcommand}".`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error(`[client-ops] ${err?.message || err}`);
    process.exit(1);
  });
}
