import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { loadProjectEnv } from './lib/env.mjs';

function collectChecks() {
  const checks = [];
  const scriptsDir = path.resolve('scripts');
  if (fs.existsSync(scriptsDir)) {
    for (const file of fs.readdirSync(scriptsDir).sort()) {
      if (file.startsWith('check-') && file.endsWith('.ts')) {
        checks.push(path.join('scripts', file));
      }
    }
  }
  const toolkitCheck = path.join('tools', 'check-toolkit.ts');
  if (fs.existsSync(path.resolve(toolkitCheck))) {
    checks.push(toolkitCheck);
  }
  return checks;
}

const checks = collectChecks();
if (checks.length === 0) {
  console.log('No check-*.ts files found.');
  process.exit(0);
}

const failures = [];
const tsxBin = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const childEnv = { ...process.env };
loadProjectEnv(process.cwd(), childEnv);

for (const checkPath of checks) {
  process.stdout.write(`Running ${checkPath}... `);
  const res = spawnSync(tsxBin, ['tsx', checkPath], {
    stdio: 'pipe',
    encoding: 'utf8',
    env: childEnv,
    shell: process.platform === 'win32'
  });
  if (res.status === 0) {
    console.log('PASS');
  } else {
    console.log('FAIL');
    if (res.stdout?.trim()) console.error(res.stdout.trim());
    if (res.stderr?.trim()) console.error(res.stderr.trim());
    failures.push(checkPath);
  }
}

console.log(`\nSummary: ${checks.length - failures.length}/${checks.length} passed.`);
if (failures.length > 0) {
  console.error('Failed checks:', failures.join(', '));
  process.exit(1);
}
