import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { getBoolFlag, getStringFlag, parseCliArgs } from './lib/cli';

const TEMPLATE_KEY_RE = /^[a-z][a-z0-9-]*$/;

function toPascalCase(value: string): string {
  return value
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}

export interface ScaffoldPlan {
  name: string;
  pascalName: string;
  base: string;
  basePascal: string;
  sourceDir: string;
  targetDir: string;
  files: Array<{ source: string; target: string; isAsset: boolean }>;
}

function copyDirFiles(dir: string, baseDir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...copyDirFiles(full, baseDir));
    } else {
      results.push(path.relative(baseDir, full));
    }
  }
  return results;
}

export function buildScaffoldPlan(
  rawName: string,
  rawBase = 'noir',
  templatesRoot = path.resolve('src', 'templates')
): ScaffoldPlan {
  const name = rawName.trim().toLowerCase();
  const base = rawBase.trim().toLowerCase();

  if (!TEMPLATE_KEY_RE.test(name)) {
    throw new Error(`Invalid template name "${rawName}". Use lowercase kebab-case (e.g. "solstice").`);
  }
  if (!TEMPLATE_KEY_RE.test(base)) {
    throw new Error(`Invalid base template name "${rawBase}".`);
  }
  if (name === base) {
    throw new Error('Target template name must differ from base template.');
  }

  const sourceDir = path.join(templatesRoot, base);
  const targetDir = path.join(templatesRoot, name);
  if (!fs.existsSync(sourceDir)) {
    throw new Error(`Base template folder not found: ${sourceDir}`);
  }
  if (fs.existsSync(targetDir)) {
    throw new Error(`Target template folder already exists: ${targetDir}`);
  }

  const pascalName = toPascalCase(name);
  const basePascal = toPascalCase(base);
  const relFiles = copyDirFiles(sourceDir, sourceDir);

  const files = relFiles.map((rel) => {
    const isAsset = rel.replace(/\\/g, '/').startsWith('assets/');
    let targetRel = rel;
    if (rel === `${basePascal}Template.astro`) {
      targetRel = `${pascalName}Template.astro`;
    }
    return {
      source: path.join(sourceDir, rel),
      target: path.join(targetDir, targetRel),
      isAsset
    };
  });

  return { name, pascalName, base, basePascal, sourceDir, targetDir, files };
}

export function transformTemplateSource(content: string, plan: ScaffoldPlan): string {
  return content
    .replace(new RegExp(`template-${plan.base}\\b`, 'g'), `template-${plan.name}`)
    .replace(new RegExp(`--${plan.base}-`, 'g'), `--${plan.name}-`)
    .replace(new RegExp(`\\b${plan.basePascal}Template\\b`, 'g'), `${plan.pascalName}Template`);
}

function main(): void {
  const parsed = parseCliArgs(process.argv.slice(2));
  const name = getStringFlag(parsed, 'name') || parsed.positionals[0] || '';
  const base = getStringFlag(parsed, 'base', 'noir');
  const dryRun = getBoolFlag(parsed, 'dry-run');
  const skipAssets = getBoolFlag(parsed, 'no-assets');

  if (!name || getBoolFlag(parsed, 'help') || getBoolFlag(parsed, 'h')) {
    console.log(`Usage:
  npx tsx tools/scaffold-template.ts --name <new-key> [--base noir] [--no-assets] [--dry-run]`);
    return;
  }

  const plan = buildScaffoldPlan(name, base);
  const selectedFiles = plan.files.filter((f) => !(skipAssets && f.isAsset));

  if (!dryRun) {
    for (const file of selectedFiles) {
      fs.mkdirSync(path.dirname(file.target), { recursive: true });
      if (file.isAsset || !/\.(astro|scss|css|js|ts)$/i.test(file.source)) {
        fs.copyFileSync(file.source, file.target);
      } else {
        const raw = fs.readFileSync(file.source, 'utf8');
        fs.writeFileSync(file.target, transformTemplateSource(raw, plan), 'utf8');
      }
    }
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        dryRun,
        templateKey: plan.name,
        componentFile: `${plan.pascalName}Template.astro`,
        base: plan.base,
        fileCount: selectedFiles.length,
        nextChecklist: [
          `Preview at /preview/${plan.name} (registry resolves automatically)`,
          `Add cover mockup at src/templates/${plan.name}/assets/cover.webp`,
          'Register template card in src/services/platform-settings.ts + src/components/landing/LandingPage.astro when ready to publish',
          'Verify mobile/tablet/desktop via: node tools/pw-verify.mjs --url http://localhost:4321/preview/' + plan.name + ' --open-cover'
        ]
      },
      null,
      2
    )
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    main();
  } catch (err: any) {
    console.error(`[scaffold-template] ${err?.message || err}`);
    process.exit(1);
  }
}
