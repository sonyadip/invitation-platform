import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { formatBytes, formatWitaTime, parseCliArgs, getStringFlag, getBoolFlag } from './lib/cli';
import { buildWaHandoffMessage } from './client-ops';
import { buildScaffoldPlan, transformTemplateSource } from './scaffold-template';
import { evaluateHookPayload, classifyLiveImpactFiles } from './hooks/guard.mjs';
import { generateSetupToken, verifySetupToken } from '../src/utils/token';
import {
  buildWhatsAppBookingUrl,
  formatWhatsAppTelephone,
  normalizeWhatsAppUrl
} from '../src/services/landing-home';
import { normalizePlatformSettingsInput } from '../src/services/platform-settings';
import { normalizeIndonesianPhone } from '../src/utils/template-helpers';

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

  // 6. Landing page WhatsApp link normalization & llms.txt verification
  assert.strictEqual(normalizeWhatsAppUrl('https://wa.me/088236262247'), 'https://wa.me/6288236262247');
  assert.strictEqual(normalizeWhatsAppUrl('http://wa.me/088236262247/'), 'https://wa.me/6288236262247');
  assert.strictEqual(normalizeWhatsAppUrl('wa.me/088236262247'), 'https://wa.me/6288236262247');
  assert.strictEqual(normalizeWhatsAppUrl('088236262247'), 'https://wa.me/6288236262247');
  assert.strictEqual(normalizeWhatsAppUrl('+62 882-3626-2247'), 'https://wa.me/6288236262247');
  assert.strictEqual(
    normalizeWhatsAppUrl('https://api.whatsapp.com/send?phone=088236262247'),
    'https://api.whatsapp.com/send?phone=6288236262247'
  );
  assert.strictEqual(normalizeWhatsAppUrl('https://wa.me/message/ABC123XYZ'), 'https://wa.me/message/ABC123XYZ');
  assert.strictEqual(normalizeWhatsAppUrl(''), 'https://wa.me/6288236262247');

  assert.strictEqual(formatWhatsAppTelephone('https://wa.me/088236262247'), '+6288236262247');
  assert.strictEqual(formatWhatsAppTelephone('https://wa.me/message/ABC123XYZ'), '+6288236262247');
  assert.strictEqual(formatWhatsAppTelephone(''), '+6288236262247');

  const homeWa = buildWhatsAppBookingUrl('https://wa.me/088236262247');
  assert.ok(homeWa.startsWith('https://wa.me/6288236262247?text='), `Unexpected WA URL: ${homeWa}`);
  assert.ok(
    buildWhatsAppBookingUrl('').startsWith('https://wa.me/6288236262247?text='),
    'Empty baseUrl should fall back to Senadda WhatsApp number'
  );

  assert.strictEqual(normalizeWhatsAppUrl('https://wa.me/62088236262247'), 'https://wa.me/6288236262247');
  assert.deepStrictEqual(
    normalizePlatformSettingsInput({ whatsapp_url: 'https://wa.me/088236262247' }),
    { whatsapp_url: 'https://wa.me/6288236262247' }
  );
  assert.deepStrictEqual(
    normalizePlatformSettingsInput({ whatsapp_url: '   ' }),
    { whatsapp_url: '' }
  );
  assert.strictEqual(normalizeIndonesianPhone('088236262247'), '6288236262247');
  assert.strictEqual(normalizeIndonesianPhone('88236262247'), '6288236262247');
  assert.strictEqual(normalizeIndonesianPhone('+62 0882-3626-2247'), '6288236262247');
  assert.strictEqual(normalizeIndonesianPhone('+81 90 1234 5678'), '819012345678');

  const llmsText = fs.readFileSync(path.resolve('public/llms.txt'), 'utf8');
  assert.ok(llmsText.includes('https://wa.me/6288236262247'), 'public/llms.txt must use 62 country code');
  assert.ok(!/wa\.me\/0\d+/.test(llmsText), 'public/llms.txt must not contain local 08xx wa.me link');

  console.log('PASS: Senadda toolkit helpers, hook guardrails, WA handoff, and scaffolder verified.');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
