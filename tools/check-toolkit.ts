import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { formatBytes, formatWitaTime, parseCliArgs, getStringFlag, getBoolFlag } from './lib/cli';
import { buildWaHandoffMessage } from './client-ops';
import { buildScaffoldPlan, transformTemplateSource } from './scaffold-template';
import { evaluateHookPayload, classifyLiveImpactFiles } from './hooks/guard.mjs';
import { generateSetupToken, verifySetupToken } from '../src/utils/token';

async function run() {
  // 1. CLI parser & formatting helpers
  const parsed = parseCliArgs([
    'create',
    '--file',
    'payload.json',
    '--upload',
    '--bitrate=96k'
  ]);
  assert.deepStrictEqual(parsed.positionals, ['create']);
  assert.strictEqual(getStringFlag(parsed, 'file'), 'payload.json');
  assert.strictEqual(getStringFlag(parsed, 'bitrate'), '96k');
  assert.strictEqual(getBoolFlag(parsed, 'upload'), true);
  assert.strictEqual(formatBytes(1536), '1.5 KB');
  assert.strictEqual(formatWitaTime('Pukul 13.00 - Selesai'), '13:00 WITA - Selesai');
  assert.strictEqual(formatWitaTime('10.00 - 14.00 WITA'), '10:00 - 14:00 WITA');

  // 2. Token generation under Node/tsx & WA handoff formatting
  const token = await generateSetupToken('demo-pasangan', 24);
  assert.strictEqual(await verifySetupToken(token), 'demo-pasangan');
  const waMsg = buildWaHandoffMessage({
    slug: 'demo-pasangan',
    setupToken: token,
    clientName: 'Sari',
    note: 'Mohon cek titik Google Maps.'
  });
  assert.ok(waMsg.includes('Halo kak Sari,'));
  assert.ok(waMsg.includes('https://senadda.id/demo-pasangan'));
  assert.ok(waMsg.includes(`https://senadda.id/setup?token=${token}`));
  assert.ok(waMsg.includes('Mohon cek titik Google Maps.'));

  // 3. Scaffold plan & source transformation (dry-run, zero disk writes)
  const plan = buildScaffoldPlan('solstice-check', 'noir');
  assert.strictEqual(plan.pascalName, 'SolsticeCheck');
  assert.ok(plan.files.some((f) => f.target.endsWith('SolsticeCheckTemplate.astro')));
  const transformed = transformTemplateSource(
    'body.template-noir { --noir-bg: #fff; } /* NoirTemplate */',
    plan
  );
  assert.strictEqual(
    transformed,
    'body.template-solstice-check { --solstice-check-bg: #fff; } /* SolsticeCheckTemplate */'
  );

  // 4. PreToolUse safety hook logic
  assert.strictEqual(
    evaluateHookPayload({
      toolCall: {
        name: 'write_file',
        args: {
          Path: 'd:/laragon/www/invitation-platform/src/templates/noir/NoirTemplate.astro',
          Content: 'https://abc.supabase.co/storage/v1/object/public/invitation-images/a.webp'
        }
      }
    }).decision,
    'deny'
  );
  assert.strictEqual(
    evaluateHookPayload({
      toolCall: {
        name: 'write_file',
        args: {
          Path: 'd:/laragon/www/invitation-platform/src/templates/noir/NoirTemplate.astro',
          Content: 'https://media.senadda.id/a/hero/cover.webp'
        }
      }
    }).decision,
    'allow'
  );
  assert.strictEqual(
    evaluateHookPayload({
      toolCall: {
        name: 'run_command',
        args: { CommandLine: 'git commit -m "test"' }
      }
    }, ['src/templates/atelier/style.scss']).decision,
    'ask'
  );
  assert.strictEqual(
    evaluateHookPayload({
      toolCall: {
        name: 'run_command',
        args: { CommandLine: 'psql -c "DROP TABLE weddings;"' }
      }
    }).decision,
    'ask'
  );
  assert.deepStrictEqual(
    classifyLiveImpactFiles([
      'README.md',
      'src/templates/atelier/style.scss',
      'src/utils/template-helpers.ts',
      'tools/client-ops.ts'
    ]),
    ['src/templates/atelier/style.scss', 'src/utils/template-helpers.ts']
  );

  // 5. Required toolkit & skill files exist
  const requiredFiles = [
    '.agents/rules/senadda-standards.md',
    '.agents/hooks.json',
    '.agents/skills/new-client/SKILL.md',
    '.agents/skills/ship/SKILL.md',
    '.agents/skills/ui-check/SKILL.md',
    '.agents/skills/new-template/SKILL.md',
    'tools/media-prep.ts',
    'tools/client-ops.ts',
    'tools/pw-verify.mjs',
    'tools/scaffold-template.ts',
    'tools/run-checks.mjs'
  ];
  for (const rel of requiredFiles) {
    assert.ok(fs.existsSync(path.resolve(rel)), `Missing toolkit file: ${rel}`);
  }

  console.log('PASS: Senadda toolkit helpers, hook guardrails, WA handoff, and scaffolder verified.');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
