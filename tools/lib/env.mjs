import fs from 'node:fs';
import path from 'node:path';

/**
 * Loads key=value pairs from `.env` without overriding existing environment variables.
 */
export function loadProjectEnv(rootDir = process.cwd(), targetEnv = process.env) {
  const envPath = path.join(rootDir, '.env');
  const loaded = {};
  if (!fs.existsSync(envPath)) return loaded;

  for (const rawLine of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;

    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    loaded[key] = value;
    if (targetEnv && targetEnv[key] === undefined) {
      targetEnv[key] = value;
    }
  }
  return loaded;
}
