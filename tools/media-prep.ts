import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { uploadToR2, isR2StorageConfigured } from '../src/services/r2-storage';
import { sanitizeFileName } from '../src/services/dashboard-crud';
import { formatBytes, getBoolFlag, getStringFlag, loadProjectEnv, parseCliArgs } from './lib/cli';

const VALID_SCOPES = new Set([
  'hero',
  'og',
  'couple',
  'gallery',
  'closing',
  'event',
  'countdown',
  'rsvp',
  'fg-logo',
  'music'
]);

const IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif|avif|bmp|tiff?)$/i;
const URL_RE = /^https?:\/\//i;

function printUsage(): void {
  console.log(`Usage:
  npx tsx tools/media-prep.ts audio --src <yt-url|local-file> [--slug <slug>] [--start 6] [--end 210] [--duration 180] [--bitrate 96k] [--name track.mp3] [--upload]
  npx tsx tools/media-prep.ts images --src <file-or-dir> [--slug <slug>] [--scope gallery] [--max-width 1600] [--quality 82] [--crop 3:4:top] [--upload]`);
}

function runCommandOrThrow(bin: string, args: string[], label: string): string {
  const res = spawnSync(bin, args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  if (res.error || res.status !== 0) {
    const detail = res.stderr?.trim() || res.stdout?.trim() || res.error?.message || `exit ${res.status}`;
    throw new Error(`${label} failed: ${detail}`);
  }
  return res.stdout || '';
}

function resolveSlugOrThrow(raw: string, upload: boolean): string {
  const slug = raw.trim().toLowerCase();
  if (upload && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    throw new Error('Valid --slug is required when using --upload.');
  }
  return slug || 'local-preview';
}

function encodeAudioWithBitrate(
  inputPath: string,
  outputPath: string,
  start: string,
  end: string,
  duration: string,
  bitrate: string
): void {
  const ffArgs = ['-y', '-i', inputPath];
  if (start) ffArgs.push('-ss', start);
  if (end) ffArgs.push('-to', end);
  else if (duration) ffArgs.push('-t', duration);
  ffArgs.push('-vn', '-ac', '2', '-ar', '44100', '-b:a', bitrate, outputPath);
  runCommandOrThrow('ffmpeg', ffArgs, `ffmpeg (${bitrate})`);
}

async function handleAudio(parsed: ReturnType<typeof parseCliArgs>): Promise<void> {
  const src = getStringFlag(parsed, 'src');
  if (!src) throw new Error('--src <youtube-url|local-file> is required.');

  const upload = getBoolFlag(parsed, 'upload');
  const slug = resolveSlugOrThrow(getStringFlag(parsed, 'slug'), upload);
  const start = getStringFlag(parsed, 'start');
  const end = getStringFlag(parsed, 'end');
  const duration = getStringFlag(parsed, 'duration');
  const requestedBitrate = getStringFlag(parsed, 'bitrate', '96k');
  const maxMb = Number(getStringFlag(parsed, 'max-mb', '4.8')) || 4.8;
  const maxBytes = maxMb * 1024 * 1024;
  const outDir = path.resolve(getStringFlag(parsed, 'out') || path.join('scratch', 'media-prep', slug, 'music'));
  fs.mkdirSync(outDir, { recursive: true });

  let rawAudioPath = src;
  let baseName = getStringFlag(parsed, 'name');

  if (URL_RE.test(src)) {
    const dlTemplate = path.join(outDir, 'raw-download.%(ext)s');
    runCommandOrThrow(
      'python',
      [
        '-m',
        'yt_dlp',
        '--no-playlist',
        '-f',
        'bestaudio/best',
        '-x',
        '--audio-format',
        'mp3',
        '--audio-quality',
        '0',
        '-o',
        dlTemplate,
        src
      ],
      'yt-dlp download'
    );
    const downloaded = fs.readdirSync(outDir).find((f) => f.startsWith('raw-download.'));
    if (!downloaded) throw new Error('yt-dlp did not produce an audio file.');
    rawAudioPath = path.join(outDir, downloaded);
    baseName ||= `${slug}-theme.mp3`;
  } else {
    rawAudioPath = path.resolve(src);
    if (!fs.existsSync(rawAudioPath)) {
      throw new Error(`Input audio/video file not found: ${rawAudioPath}`);
    }
    baseName ||= `${path.basename(rawAudioPath, path.extname(rawAudioPath))}.mp3`;
  }

  const cleanFile = sanitizeFileName(baseName.endsWith('.mp3') ? baseName : `${baseName}.mp3`);
  const outFile = path.join(outDir, cleanFile);

  const bitrates = Array.from(new Set([requestedBitrate, '80k', '64k']));
  let chosenBitrate = requestedBitrate;
  for (const br of bitrates) {
    chosenBitrate = br;
    encodeAudioWithBitrate(rawAudioPath, outFile, start, end, duration, br);
    if (fs.statSync(outFile).size <= maxBytes) break;
  }

  const sizeBytes = fs.statSync(outFile).size;
  if (sizeBytes > 5 * 1024 * 1024) {
    throw new Error(`Compressed MP3 (${formatBytes(sizeBytes)}) still exceeds 5 MB dashboard limit. Pass --duration or --end to trim.`);
  }

  // Clean up temporary YouTube download so scratch stays lean.
  if (URL_RE.test(src) && fs.existsSync(rawAudioPath) && rawAudioPath !== outFile) {
    fs.unlinkSync(rawAudioPath);
  }

  let r2Url: string | null = null;
  if (upload) {
    if (!isR2StorageConfigured(process.env)) {
      throw new Error('R2 credentials are missing in .env / environment.');
    }
    const key = `${slug}/music/${cleanFile}`;
    r2Url = await uploadToR2(key, fs.readFileSync(outFile), 'audio/mpeg', process.env);
  }

  console.log(
    JSON.stringify(
      {
        mode: 'audio',
        slug,
        localPath: outFile,
        bitrate: chosenBitrate,
        sizeBytes,
        sizeFormatted: formatBytes(sizeBytes),
        r2Url
      },
      null,
      2
    )
  );
}

const PYTHON_WEBP_SCRIPT = `
import json, os, sys
from PIL import Image, ImageOps

payload = json.loads(sys.argv[1])
out_dir = payload["outDir"]
max_width = int(payload["maxWidth"])
quality = int(payload["quality"])
crop_spec = payload.get("crop") or ""
os.makedirs(out_dir, exist_ok=True)

def apply_crop(img, spec):
    if not spec:
        return img
    parts = spec.split(":")
    rw, rh = float(parts[0]), float(parts[1])
    anchor = parts[2] if len(parts) > 2 else "center"
    target_ratio = rw / rh
    w, h = img.size
    current_ratio = w / h
    if abs(current_ratio - target_ratio) < 0.01:
        return img
    if current_ratio > target_ratio:
        new_w = max(1, int(round(h * target_ratio)))
        left = (w - new_w) // 2
        if anchor == "left": left = 0
        elif anchor == "right": left = w - new_w
        return img.crop((left, 0, left + new_w, h))
    else:
        new_h = max(1, int(round(w / target_ratio)))
        top = (h - new_h) // 2
        if anchor == "top": top = 0
        elif anchor == "bottom": top = h - new_h
        return img.crop((0, top, w, top + new_h))

results = []
for item in payload["files"]:
    src = item["src"]
    out_name = item["outName"]
    out_path = os.path.join(out_dir, out_name)
    with Image.open(src) as img:
        img = ImageOps.exif_transpose(img)
        img = apply_crop(img, crop_spec)
        if max_width > 0 and img.width > max_width:
            new_h = max(1, int(round(img.height * (max_width / img.width))))
            img = img.resize((max_width, new_h), Image.Resampling.LANCZOS)
        if img.mode not in ("RGB", "RGBA"):
            img = img.convert("RGBA" if "A" in img.getbands() else "RGB")
        img.save(out_path, format="WEBP", quality=quality, method=6)
        w, h = img.size
    results.append({
        "src": src,
        "outPath": out_path,
        "outName": out_name,
        "width": w,
        "height": h,
        "sizeBytes": os.path.getsize(out_path)
    })

print(json.dumps(results))
`;

async function handleImages(parsed: ReturnType<typeof parseCliArgs>): Promise<void> {
  const srcRaw = getStringFlag(parsed, 'src');
  if (!srcRaw) throw new Error('--src <file-or-dir> is required.');

  const upload = getBoolFlag(parsed, 'upload');
  const slug = resolveSlugOrThrow(getStringFlag(parsed, 'slug'), upload);
  const scope = getStringFlag(parsed, 'scope', 'gallery').toLowerCase();
  if (!VALID_SCOPES.has(scope)) {
    throw new Error(`Invalid --scope "${scope}". Allowed: ${Array.from(VALID_SCOPES).join(', ')}`);
  }

  const maxWidth = Number(getStringFlag(parsed, 'max-width', scope === 'og' ? '1200' : '1600')) || 1600;
  const quality = Number(getStringFlag(parsed, 'quality', '82')) || 82;
  const crop = getStringFlag(parsed, 'crop');
  const outDir = path.resolve(getStringFlag(parsed, 'out') || path.join('scratch', 'media-prep', slug, scope));

  const srcPath = path.resolve(srcRaw);
  if (!fs.existsSync(srcPath)) throw new Error(`Source path not found: ${srcPath}`);

  const stat = fs.statSync(srcPath);
  const sourceFiles = stat.isDirectory()
    ? fs
        .readdirSync(srcPath)
        .filter((f) => IMAGE_EXT_RE.test(f))
        .sort()
        .map((f) => path.join(srcPath, f))
    : [srcPath];

  if (sourceFiles.length === 0) {
    throw new Error(`No supported raster images found in ${srcPath}`);
  }

  const seenNames = new Set<string>();
  const batchPayload = sourceFiles.map((file, idx) => {
    const base = path.basename(file, path.extname(file));
    let clean = sanitizeFileName(`${base}.webp`);
    if (seenNames.has(clean)) {
      clean = sanitizeFileName(`${base}-${idx + 1}.webp`);
    }
    seenNames.add(clean);
    return { src: file, outName: clean };
  });

  const pyStdout = runCommandOrThrow(
    'python',
    ['-c', PYTHON_WEBP_SCRIPT, JSON.stringify({ outDir, maxWidth, quality, crop, files: batchPayload })],
    'Pillow WebP conversion'
  );
  const converted = JSON.parse(pyStdout.trim()) as Array<{
    src: string;
    outPath: string;
    outName: string;
    width: number;
    height: number;
    sizeBytes: number;
  }>;

  if (upload && !isR2StorageConfigured(process.env)) {
    throw new Error('R2 credentials are missing in .env / environment.');
  }

  const items = [];
  for (const item of converted) {
    let r2Url: string | null = null;
    if (upload) {
      const key = `${slug}/${scope}/${item.outName}`;
      r2Url = await uploadToR2(key, fs.readFileSync(item.outPath), 'image/webp', process.env);
    }
    items.push({
      ...item,
      sizeFormatted: formatBytes(item.sizeBytes),
      r2Url
    });
  }

  console.log(
    JSON.stringify(
      {
        mode: 'images',
        slug,
        scope,
        count: items.length,
        urls: items.map((i) => i.r2Url).filter(Boolean),
        items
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

  if (!subcommand || subcommand === '--help' || subcommand === '-h') {
    printUsage();
    return;
  }

  if (subcommand === 'audio') {
    await handleAudio(parsed);
  } else if (subcommand === 'images') {
    await handleImages(parsed);
  } else {
    throw new Error(`Unknown subcommand "${subcommand}". Use "audio" or "images".`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error(`[media-prep] ${err?.message || err}`);
    process.exit(1);
  });
}
