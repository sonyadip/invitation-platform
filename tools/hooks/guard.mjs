import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const SUPABASE_PUBLIC_STORAGE_RE = /https?:\/\/[^/\s"'`]+\.supabase\.co\/storage\/v1\/object\/public\//i;
const ALLOWLIST_PATHS = [
  'src/services/r2-storage.ts',
  'src/utils/cdn.ts',
  'src/pages/storage/v1/object/public/',
  'scripts/check-',
  'tools/hooks/guard.mjs',
  'tools/check-toolkit.ts',
  '.agents/'
];
const GIT_GUARD_RE = /\bgit\s+(commit|push|reset\s+--hard|clean\s+-[a-z]*f|checkout\s+--)\b/i;
const DB_DESTRUCTIVE_RE = /\b(DROP\s+TABLE|TRUNCATE\s+(?:TABLE\s+)?|DELETE\s+FROM\s+(?:weddings|invitation_settings|wedding_events|gift_accounts|gallery_images|platform_settings|rsvps))\b/i;
const LIVE_IMPACT_PATTERNS = [
  /^src\/templates\//i,
  /^src\/layouts\//i,
  /^src\/components\/common\//i,
  /^src\/utils\/template-helpers\.ts$/i,
  /^src\/services\/invitation/i,
  /^src\/services\/platform-settings\.ts$/i,
  /^src\/pages\/\[slug\]\.astro$/i,
  /^src\/pages\/api\//i,
  /^db\//i
];

function normalizePath(p) {
  return String(p || '').replace(/\\/g, '/').toLowerCase();
}

/**
 * Filters changed repository paths down to files that can impact live published invitations.
 * @param {string[]} paths
 * @returns {string[]}
 */
export function classifyLiveImpactFiles(paths) {
  return (paths || [])
    .map((p) => String(p || '').replace(/\\/g, '/').trim())
    .filter((p) => p && LIVE_IMPACT_PATTERNS.some((re) => re.test(p)));
}

function getChangedFilesSafely() {
  try {
    const out = execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8', timeout: 2000 });
    return out
      .split(/\r?\n/)
      .filter((line) => line.length > 3)
      .map((line) => line.slice(3).replace(/^.* -> /, '').trim());
  } catch {
    return [];
  }
}

export function evaluateHookPayload(payload, changedFilesOverride) {
  const toolName = String(payload?.toolCall?.name || '').toLowerCase();
  const args = payload?.toolCall?.args || {};

  if (toolName === 'write_file' || toolName === 'edit_file') {
    const targetPath = normalizePath(args.Path || args.path || '');
    const isCodeOrDb =
      targetPath.includes('/src/') ||
      targetPath.includes('/db/') ||
      targetPath.includes('/tools/');
    const isExempt = ALLOWLIST_PATHS.some((allow) => targetPath.includes(allow));

    if (isCodeOrDb && !isExempt) {
      const textChunks = [args.Content, args.Replacement, args.Target];
      if (Array.isArray(args.Edits)) {
        for (const edit of args.Edits) {
          textChunks.push(edit?.Replacement);
        }
      }
      const combined = textChunks.filter(Boolean).join('\n');
      if (SUPABASE_PUBLIC_STORAGE_RE.test(combined)) {
        return {
          decision: 'deny',
          reason:
            'R2 Policy Guard: Do not write supabase.co/storage/v1/object/public URLs into application or DB code. Upload media to Cloudflare R2 (media.senadda.id) via tools/media-prep.ts or /api/admin/media.'
        };
      }
      if (DB_DESTRUCTIVE_RE.test(combined)) {
        return {
          decision: 'ask',
          reason:
            'Single-DB Safeguard: Detected destructive SQL (DROP/TRUNCATE/DELETE) in code targeting shared production Supabase. Confirm backup and rollback steps first.'
        };
      }
    }
  }

  if (toolName === 'run_command') {
    const cmd = String(args.CommandLine || args.command || '');
    if (DB_DESTRUCTIVE_RE.test(cmd)) {
      return {
        decision: 'ask',
        reason:
          'Single-DB Safeguard: Destructive DB command detected on shared local/live database. Confirm backup first.'
      };
    }
    if (GIT_GUARD_RE.test(cmd)) {
      const changed = changedFilesOverride ?? getChangedFilesSafely();
      const liveHits = classifyLiveImpactFiles(changed);
      const liveMsg = liveHits.length
        ? ` Live-impact files detected (${liveHits.slice(0, 5).join(', ')}${liveHits.length > 5 ? ', ...' : ''}).`
        : '';
      return {
        decision: 'ask',
        reason: `Git Safeguard: Confirm exact file list and approval with the user before running git write/destructive commands.${liveMsg}`
      };
    }
  }

  return { decision: 'allow' };
}

async function main() {
  const raw = fs.readFileSync(0, 'utf8').trim();
  if (!raw) {
    process.stdout.write(JSON.stringify({ decision: 'allow' }));
    return;
  }
  const payload = JSON.parse(raw);
  const result = evaluateHookPayload(payload);
  process.stdout.write(JSON.stringify(result));
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(() => {
    process.stdout.write(JSON.stringify({ decision: 'allow' }));
  });
}
