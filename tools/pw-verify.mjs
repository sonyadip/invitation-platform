import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { loadProjectEnv } from './lib/env.mjs';

const VIEWPORT_MAP = {
  mobile: { name: 'mobile', width: 375, height: 812 },
  tablet: { name: 'tablet', width: 768, height: 1024 },
  desktop: { name: 'desktop', width: 1440, height: 900 }
};

function parseArgs(argv) {
  const urls = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith('--')) {
      urls.push(token);
      continue;
    }
    const body = token.slice(2);
    const eqIdx = body.indexOf('=');
    if (eqIdx > -1) {
      const k = body.slice(0, eqIdx);
      const v = body.slice(eqIdx + 1);
      if (k === 'url') urls.push(v);
      else flags[k] = v;
      continue;
    }
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('--')) {
      if (body === 'url') urls.push(next);
      else flags[body] = next;
      i++;
    } else {
      flags[body] = true;
    }
  }
  if (typeof flags.urls === 'string') {
    for (const u of flags.urls.split(',')) {
      if (u.trim()) urls.push(u.trim());
    }
  }
  return { urls, flags };
}

function sanitizeLabel(urlStr) {
  try {
    const u = new URL(urlStr);
    const cleanPath = (u.pathname || '/home').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'home';
    return cleanPath.toLowerCase();
  } catch {
    return 'page';
  }
}

async function launchBrowser() {
  try {
    return await chromium.launch({ channel: 'msedge', headless: true });
  } catch {
    return await chromium.launch({ headless: true });
  }
}

async function loginAdminIfRequested(context, baseUrl, flags, envMap) {
  if (!flags['auth-admin']) return;
  const username = String(flags['auth-user'] || process.env.ADMIN_USERNAME || envMap.ADMIN_USERNAME || 'admin');
  const password = String(flags['auth-pass'] || process.env.DASHBOARD_PASSWORD || envMap.DASHBOARD_PASSWORD || '');
  if (!password) {
    throw new Error('DASHBOARD_PASSWORD not found in .env or --auth-pass for --auth-admin.');
  }
  const page = await context.newPage();
  await page.goto(`${baseUrl}/login`, { waitUntil: 'networkidle' });
  await page.fill('input[name="username"]', username);
  await page.fill('input[name="password"]', password);
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'networkidle' }),
    page.click('button[type="submit"]')
  ]);
  await page.close();
}

async function inspectPage(page, url, vp, options) {
  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      if (!txt.includes('Outdated Optimize Dep')) consoleErrors.push(txt);
    }
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('response', (res) => {
    if (res.status() >= 400 && !res.url().includes('favicon.ico')) {
      failedRequests.push(`${res.status()} ${res.url()}`);
    }
  });

  const resp = await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
  const httpStatus = resp ? resp.status() : 0;

  if (options.openCover) {
    const openBtn = page.locator('[data-template-open], .cover-open-btn, .cover-popup__action').first();
    if (await openBtn.count()) {
      await openBtn.click({ force: true }).catch(() => {});
      await page.waitForTimeout(1200);
    }
  }

  // Scroll down in steps to trigger IntersectionObserver animations and lazy images.
  await page.evaluate(async () => {
    const step = Math.max(300, Math.round(window.innerHeight * 0.8));
    for (let y = 0; y <= document.body.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 120));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(600);

  const metrics = await page.evaluate(() => {
    const docEl = document.documentElement;
    const horizontalOverflow = docEl.scrollWidth > window.innerWidth;
    const overflowDelta = docEl.scrollWidth - window.innerWidth;

    const brokenImages = Array.from(document.querySelectorAll('img'))
      .filter((img) => {
        const style = window.getComputedStyle(img);
        if (style.display === 'none' || style.visibility === 'hidden') return false;
        return img.complete && img.naturalWidth === 0;
      })
      .map((img) => img.currentSrc || img.getAttribute('src') || 'img');

    const stuckAnimated = Array.from(document.querySelectorAll('[data-animate]'))
      .filter((el) => {
        const rect = el.getBoundingClientRect();
        const style = window.getComputedStyle(el);
        return rect.width > 0 && rect.height > 0 && style.opacity === '0';
      }).length;

    return {
      horizontalOverflow,
      overflowDelta,
      brokenImages,
      stuckAnimated
    };
  });

  fs.mkdirSync(options.outDir, { recursive: true });
  const label = sanitizeLabel(url);
  const shots = [];

  const topShot = path.join(options.outDir, `${label}-${vp.name}.png`);
  await page.screenshot({ path: topShot, fullPage: options.fullPage });
  shots.push(topShot);

  if (options.sections) {
    const sections = page.locator('section');
    const count = Math.min(await sections.count(), 10);
    for (let i = 0; i < count; i++) {
      const sec = sections.nth(i);
      if (await sec.isVisible().catch(() => false)) {
        const secShot = path.join(options.outDir, `${label}-${vp.name}-sec-${String(i + 1).padStart(2, '0')}.png`);
        await sec.screenshot({ path: secShot }).catch(() => {});
        shots.push(secShot);
      }
    }
  }

  const ok =
    httpStatus > 0 &&
    httpStatus < 400 &&
    !metrics.horizontalOverflow &&
    consoleErrors.length === 0 &&
    pageErrors.length === 0 &&
    metrics.brokenImages.length === 0;

  return {
    url,
    viewport: `${vp.width}x${vp.height}`,
    httpStatus,
    ok,
    ...metrics,
    consoleErrors,
    pageErrors,
    failedRequests: failedRequests.slice(0, 10),
    shots
  };
}

async function main() {
  const { urls, flags } = parseArgs(process.argv.slice(2));
  if (flags.help || flags.h || urls.length === 0) {
    console.log(`Usage:
  node tools/pw-verify.mjs --url http://localhost:4321 [--urls url1,url2] [--viewports mobile,tablet,desktop] [--open-cover] [--sections] [--full-page] [--auth-admin] [--out scratch/pw-verify]`);
    return;
  }

  const envMap = loadProjectEnv(process.cwd(), null);
  const vpKeys = String(flags.viewports || 'mobile,tablet,desktop')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter((k) => VIEWPORT_MAP[k]);
  const viewports = vpKeys.map((k) => VIEWPORT_MAP[k]);
  const outDir = path.resolve(String(flags.out || path.join('scratch', 'pw-verify')));
  const options = {
    openCover: Boolean(flags['open-cover']),
    sections: Boolean(flags.sections),
    fullPage: Boolean(flags['full-page']),
    outDir
  };

  const firstOrigin = new URL(urls[0]).origin;
  const browser = await launchBrowser();
  const reports = [];

  try {
    for (const vp of viewports) {
      const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      await loginAdminIfRequested(context, firstOrigin, flags, envMap);
      for (const targetUrl of urls) {
        const page = await context.newPage();
        try {
          reports.push(await inspectPage(page, targetUrl, vp, options));
        } finally {
          await page.close();
        }
      }
      await context.close();
    }
  } finally {
    await browser.close();
  }

  const failed = reports.filter((r) => !r.ok);
  console.log(
    JSON.stringify(
      {
        totalChecks: reports.length,
        passed: reports.length - failed.length,
        failed: failed.length,
        reports
      },
      null,
      2
    )
  );
  if (failed.length > 0) process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error(`[pw-verify] ${err?.message || err}`);
    process.exit(1);
  });
}
