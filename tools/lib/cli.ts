export { loadProjectEnv } from './env.mjs';

export interface ParsedCliArgs {
  positionals: string[];
  flags: Record<string, string | boolean>;
  multiFlags: Record<string, string[]>;
}

/**
 * Parses CLI positional arguments and `--key value` / `--flag` options.
 */
export function parseCliArgs(argv: string[]): ParsedCliArgs {
  const positionals: string[] = [];
  const flags: Record<string, string | boolean> = {};
  const multiFlags: Record<string, string[]> = {};

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith('--')) {
      positionals.push(token);
      continue;
    }

    const body = token.slice(2);
    const eqIdx = body.indexOf('=');
    if (eqIdx > -1) {
      const key = body.slice(0, eqIdx);
      const val = body.slice(eqIdx + 1);
      flags[key] = val;
      (multiFlags[key] ||= []).push(val);
      continue;
    }

    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('--')) {
      flags[body] = next;
      (multiFlags[body] ||= []).push(next);
      i++;
    } else {
      flags[body] = true;
    }
  }

  return { positionals, flags, multiFlags };
}

export function getStringFlag(parsed: ParsedCliArgs, key: string, fallback = ''): string {
  const val = parsed.flags[key];
  return typeof val === 'string' ? val : fallback;
}

export function getBoolFlag(parsed: ParsedCliArgs, key: string): boolean {
  const val = parsed.flags[key];
  return val === true || val === 'true' || val === '1';
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 1024) return `${Math.max(0, Math.round(bytes))} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Normalizes event time strings toward Senadda's `HH:MM WITA - Selesai` convention.
 */
export function formatWitaTime(raw: string, timezone = 'WITA'): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';

  let normalized = trimmed
    .replace(/\bpukul\b\s*/gi, '')
    .replace(/(\d{1,2})\.(\d{2})/g, '$1:$2')
    .replace(/\s*[-–—]\s*/g, ' - ')
    .replace(/\bs\.?d\.?\b/gi, '-')
    .replace(new RegExp(`\\b${timezone}\\b`, 'gi'), '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+-\s+/g, ' - ')
    .trim();

  if (normalized.includes(' - ')) {
    const [start, end] = normalized.split(' - ').map((s) => s.trim());
    if (/^selesai$/i.test(end)) {
      return `${start} ${timezone} - Selesai`;
    }
    return `${start} - ${end} ${timezone}`;
  }
  return `${normalized} ${timezone}`;
}
