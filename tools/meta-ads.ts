import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { getBoolFlag, getStringFlag, loadProjectEnv, parseCliArgs, type ParsedCliArgs } from './lib/cli';

export const DEFAULT_API_VERSION = 'v27.0';

const ZERO_DECIMAL_CURRENCIES = new Set([
  'BIF',
  'CLP',
  'DJF',
  'GNF',
  'IDR',
  'ISK',
  'JPY',
  'KMF',
  'KRW',
  'PYG',
  'RWF',
  'TWD',
  'UGX',
  'VND',
  'VUV',
  'XAF',
  'XOF',
  'XPF'
]);

export interface MetaActionEntry {
  action_type: string;
  value: string;
}

export interface AdAccountInfo {
  id: string;
  account_id?: string;
  name?: string;
  currency?: string;
  timezone_name?: string;
  account_status?: number;
  min_daily_budget?: number;
  amount_spent?: string;
  spend_cap?: string;
  business?: { id: string; name: string };
}

export interface InsightRow {
  campaign_id?: string;
  campaign_name?: string;
  adset_id?: string;
  adset_name?: string;
  ad_id?: string;
  ad_name?: string;
  date_start?: string;
  date_stop?: string;
  spend?: string;
  impressions?: string;
  reach?: string;
  frequency?: string;
  clicks?: string;
  inline_link_clicks?: string;
  ctr?: string;
  inline_link_click_ctr?: string;
  cpc?: string;
  cpm?: string;
  actions?: MetaActionEntry[];
  action_values?: MetaActionEntry[];
  cost_per_action_type?: MetaActionEntry[];
  [key: string]: unknown;
}

export interface InsightsActionSummary {
  linkClicks: number;
  landingPageViews: number;
  leads: number;
  messagingConversations: number;
  purchases: number;
  purchaseValue: number;
  roas: number | null;
}

interface MetaGraphErrorBody {
  error?: {
    message?: string;
    type?: string;
    code?: number;
    error_subcode?: number;
    error_user_title?: string;
    error_user_msg?: string;
    fbtrace_id?: string;
  };
}

interface RuntimeConfig {
  token: string;
  apiVersion: string;
  defaultAccountId: string;
}

function printUsage(): void {
  console.log(`Usage:
  npx tsx tools/meta-ads.ts whoami
  npx tsx tools/meta-ads.ts accounts
  npx tsx tools/meta-ads.ts pages
  npx tsx tools/meta-ads.ts pixels [--account <act_id>]
  npx tsx tools/meta-ads.ts campaigns [--account <act_id>] [--status ACTIVE|PAUSED|ALL] [--limit 25]
  npx tsx tools/meta-ads.ts adsets [--account <act_id>] [--campaign <id>] [--limit 25]
  npx tsx tools/meta-ads.ts ads [--account <act_id>] [--adset <id>] [--limit 25]
  npx tsx tools/meta-ads.ts targeting --q <query> [--type adinterest|adgeolocation|adworkposition] [--country ID] [--limit 15]
  npx tsx tools/meta-ads.ts insights [--account <act_id>] [--level account|campaign|adset|ad] [--preset last_7d] [--since YYYY-MM-DD --until YYYY-MM-DD] [--time-increment 1] [--breakdowns publisher_platform,platform_position] [--out <file.csv|file.json>]
  npx tsx tools/meta-ads.ts report [--account <act_id>] [--preset last_7d] [--since YYYY-MM-DD --until YYYY-MM-DD] [--out <file.md>]

Write commands (dry-run by default; pass --confirm to execute, always defaults to PAUSED):
  npx tsx tools/meta-ads.ts upload-image --file <image_path> [--account <act_id>] [--confirm]
  npx tsx tools/meta-ads.ts create-campaign --file <payload.json> [--account <act_id>] [--confirm]
  npx tsx tools/meta-ads.ts create-adset --file <payload.json> [--account <act_id>] [--confirm]
  npx tsx tools/meta-ads.ts create-creative --file <payload.json> [--account <act_id>] [--confirm]
  npx tsx tools/meta-ads.ts create-ad --file <payload.json> [--account <act_id>] [--confirm]
  npx tsx tools/meta-ads.ts set-status --id <object_id> --status PAUSED|ACTIVE [--confirm]
  npx tsx tools/meta-ads.ts call <GET|POST|DELETE> <endpoint> [--param key=val ...] [--file <json>] [--confirm]`);
}

/**
 * Normalizes a Meta Ad Account ID to the canonical `act_<digits>` format.
 */
export function normalizeAdAccountId(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) {
    throw new Error('Ad Account ID is required (example: act_1234567890).');
  }
  const normalized = trimmed.startsWith('act_') ? trimmed : `act_${trimmed}`;
  if (!/^act_\d+$/.test(normalized)) {
    throw new Error(`Invalid Ad Account ID "${raw}". Expected digits or act_<digits>.`);
  }
  return normalized;
}

/**
 * Returns Meta Marketing API currency offset (1 for zero-decimal currencies such as IDR, 100 otherwise).
 */
export function getCurrencyOffset(currency = 'IDR'): number {
  return ZERO_DECIMAL_CURRENCIES.has(String(currency || 'IDR').trim().toUpperCase()) ? 1 : 100;
}

/**
 * Formats a display monetary value (already in major units, e.g. Insights API spend) as currency text.
 */
export function formatDisplayCurrency(displayValue: number | string | undefined, currency = 'IDR'): string {
  const numeric = Number(displayValue ?? 0);
  if (!Number.isFinite(numeric)) return `0 ${currency}`;
  const code = String(currency || 'IDR').trim().toUpperCase();
  const fractionDigits = getCurrencyOffset(code) === 1 ? 0 : 2;
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: code,
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits
  }).format(numeric);
}

/**
 * Formats a Meta API monetary value (in API currency units) into human-readable currency text.
 */
export function formatCurrencyAmount(rawApiAmount: number | string | undefined, currency = 'IDR'): string {
  const numeric = Number(rawApiAmount ?? 0);
  if (!Number.isFinite(numeric)) return `0 ${currency}`;
  const code = String(currency || 'IDR').trim().toUpperCase();
  return formatDisplayCurrency(numeric / getCurrencyOffset(code), code);
}

/**
 * Converts a display monetary amount (e.g. 100000 IDR or 15 USD) into Meta API integer units.
 */
export function toApiBudgetAmount(displayAmount: number, currency = 'IDR'): number {
  if (!Number.isFinite(displayAmount) || displayAmount <= 0) {
    throw new Error(`Budget amount must be a positive number, got "${displayAmount}".`);
  }
  return Math.round(displayAmount * getCurrencyOffset(currency));
}

/**
 * Enforces safety defaults on write payloads before sending to Meta Marketing API.
 */
export function validateWritePayload(
  payload: Record<string, unknown>,
  options: { allowActive?: boolean; requireSpecialAdCategories?: boolean } = {}
): Record<string, unknown> {
  const next: Record<string, unknown> = { ...payload };
  const status = String(next.status ?? 'PAUSED').trim().toUpperCase();

  if (status === 'ACTIVE' && !options.allowActive) {
    throw new Error(
      'Safety Guard: Creating objects directly with status="ACTIVE" is blocked. Create as "PAUSED" first, inspect in Ads Manager, then activate explicitly via set-status.'
    );
  }
  next.status = status;

  if (options.requireSpecialAdCategories && next.special_ad_categories === undefined) {
    next.special_ad_categories = [];
  }
  return next;
}

/**
 * Extracts normalized conversion metrics and ROAS from Meta Insights `actions` and `action_values`.
 */
export function summarizeActions(
  actions: MetaActionEntry[] = [],
  actionValues: MetaActionEntry[] = [],
  spend = 0
): InsightsActionSummary {
  const mapSum = (entries: MetaActionEntry[], types: string[]): number => {
    for (const type of types) {
      const hit = entries.find((item) => item.action_type === type);
      if (hit) return Number(hit.value || 0);
    }
    return 0;
  };

  const linkClicks = mapSum(actions, ['link_click']);
  const landingPageViews = mapSum(actions, ['landing_page_view', 'omni_landing_page_view']);
  const leads = mapSum(actions, ['lead', 'onsite_conversion.lead_grouped', 'offsite_conversion.fb_pixel_lead']);
  const messagingConversations = mapSum(actions, [
    'onsite_conversion.messaging_conversation_started_7d',
    'onsite_conversion.messaging_first_reply'
  ]);
  const purchases = mapSum(actions, ['purchase', 'omni_purchase', 'offsite_conversion.fb_pixel_purchase']);
  const purchaseValue = mapSum(actionValues, ['purchase', 'omni_purchase', 'offsite_conversion.fb_pixel_purchase']);
  const roas = spend > 0 && purchaseValue > 0 ? Number((purchaseValue / spend).toFixed(2)) : null;

  return {
    linkClicks,
    landingPageViews,
    leads,
    messagingConversations,
    purchases,
    purchaseValue,
    roas
  };
}

/**
 * Parses `--param key=value` pairs into a plain string map.
 */
export function parseKeyValuePairs(entries: string[]): Record<string, string> {
  const result: Record<string, string> = {};
  for (const entry of entries) {
    const idx = entry.indexOf('=');
    if (idx <= 0) {
      throw new Error(`Invalid parameter "${entry}". Expected key=value.`);
    }
    const key = entry.slice(0, idx).trim();
    const val = entry.slice(idx + 1);
    result[key] = val;
  }
  return result;
}

/**
 * Serializes row objects into RFC-4180 CSV text.
 */
export function toCsv(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return '';
  const headers = Array.from(
    rows.reduce((set, row) => {
      for (const key of Object.keys(row)) set.add(key);
      return set;
    }, new Set<string>())
  );
  const escapeCell = (val: unknown): string => {
    const str = val === null || val === undefined
      ? ''
      : typeof val === 'object'
        ? JSON.stringify(val)
        : String(val);
    return /[",\r\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };
  const lines = [
    headers.map(escapeCell).join(','),
    ...rows.map((row) => headers.map((header) => escapeCell(row[header])).join(','))
  ];
  return lines.join('\n');
}

function escapeMdCell(val: unknown): string {
  return String(val ?? '').replace(/\|/g, '\\|');
}

function num(val: unknown): number {
  const parsed = Number(val ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Builds a structured Markdown analytics report from Meta Ads account & insights data.
 */
export function buildInsightsReportMarkdown(params: {
  account: AdAccountInfo;
  presetLabel: string;
  accountRows: InsightRow[];
  campaignRows: InsightRow[];
  dailyRows?: InsightRow[];
}): string {
  const currency = params.account.currency || 'IDR';
  const formatInsightSpend = (val: unknown): string =>
    formatDisplayCurrency(num(val), currency);

  const summary = params.accountRows[0] || {};
  const totalSpend = num(summary.spend);
  const totalImpr = num(summary.impressions);
  const totalReach = num(summary.reach);
  const totalClicks = num(summary.clicks);
  const totalLinkClicks = num(summary.inline_link_clicks);
  const actionStats = summarizeActions(summary.actions, summary.action_values, totalSpend);
  const avgCtr = num(summary.ctr);
  const avgCpc = num(summary.cpc);
  const avgCpm = num(summary.cpm);
  const freq = num(summary.frequency);

  const lines: string[] = [
    `# Laporan Performa Meta Ads — ${params.account.name || params.account.id}`,
    '',
    `- **Ad Account:** \`${params.account.id}\` (${currency}, ${params.account.timezone_name || 'UTC'})`,
    `- **Periode:** ${params.presetLabel}`,
    `- **Dibuat:** ${new Date().toISOString()}`,
    '',
    '## Ringkasan Akun',
    '',
    '| Metrik | Nilai |',
    '| :--- | :--- |',
    `| Total Spend | ${formatInsightSpend(totalSpend)} |`,
    `| Impressions | ${totalImpr.toLocaleString('id-ID')} |`,
    `| Reach | ${totalReach.toLocaleString('id-ID')} |`,
    `| Frequency | ${freq.toFixed(2)} |`,
    `| Total Clicks (All) | ${totalClicks.toLocaleString('id-ID')} |`,
    `| Link Clicks | ${(totalLinkClicks || actionStats.linkClicks).toLocaleString('id-ID')} |`,
    `| Landing Page Views | ${actionStats.landingPageViews.toLocaleString('id-ID')} |`,
    `| CTR (All) | ${avgCtr.toFixed(2)}% |`,
    `| CPC (All) | ${formatInsightSpend(avgCpc)} |`,
    `| CPM | ${formatInsightSpend(avgCpm)} |`,
    `| Leads | ${actionStats.leads.toLocaleString('id-ID')} |`,
    `| Percakapan WA/DM | ${actionStats.messagingConversations.toLocaleString('id-ID')} |`,
    `| Purchases | ${actionStats.purchases.toLocaleString('id-ID')} |`,
    `| ROAS | ${actionStats.roas !== null ? `${actionStats.roas}x` : '-'} |`,
    ''
  ];

  lines.push('## Breakdown per Campaign', '');
  if (params.campaignRows.length === 0) {
    lines.push('_Belum ada data spend campaign pada periode ini._', '');
  } else {
    lines.push(
      '| Campaign | Spend | Impr. | Freq. | Link Clicks | CTR | CPC | Leads / Chat / Purchase |',
      '| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |'
    );
    const sorted = [...params.campaignRows].sort((a, b) => num(b.spend) - num(a.spend));
    for (const row of sorted) {
      const rowSpend = num(row.spend);
      const act = summarizeActions(row.actions, row.action_values, rowSpend);
      const results = [
        act.leads ? `${act.leads} lead` : '',
        act.messagingConversations ? `${act.messagingConversations} chat` : '',
        act.purchases ? `${act.purchases} buy` : ''
      ]
        .filter(Boolean)
        .join(', ') || '0';
      lines.push(
        `| ${escapeMdCell(row.campaign_name || row.campaign_id || '-')} | ${formatInsightSpend(rowSpend)} | ${num(row.impressions).toLocaleString('id-ID')} | ${num(row.frequency).toFixed(2)} | ${(num(row.inline_link_clicks) || act.linkClicks).toLocaleString('id-ID')} | ${num(row.ctr).toFixed(2)}% | ${formatInsightSpend(row.cpc)} | ${results} |`
      );
    }
    lines.push('');
  }

  if (params.dailyRows && params.dailyRows.length > 0) {
    lines.push(
      '## Tren Harian',
      '',
      '| Tanggal | Spend | Impressions | Link Clicks | CTR | CPC |',
      '| :--- | ---: | ---: | ---: | ---: | ---: |'
    );
    for (const day of params.dailyRows) {
      const act = summarizeActions(day.actions, day.action_values, num(day.spend));
      lines.push(
        `| ${day.date_start || '-'} | ${formatInsightSpend(day.spend)} | ${num(day.impressions).toLocaleString('id-ID')} | ${(num(day.inline_link_clicks) || act.linkClicks).toLocaleString('id-ID')} | ${num(day.ctr).toFixed(2)}% | ${formatInsightSpend(day.cpc)} |`
      );
    }
    lines.push('');
  }

  const alerts: string[] = [];
  for (const row of params.campaignRows) {
    const f = num(row.frequency);
    const s = num(row.spend);
    const act = summarizeActions(row.actions, row.action_values, s);
    if (f >= 3.0) {
      alerts.push(`- **Ad Fatigue Warning (${row.campaign_name}):** Frequency mencapai ${f.toFixed(2)} (>= 3.0), pertimbangkan refresh kreatif/hook.`);
    }
    if (s > 0 && act.leads === 0 && act.messagingConversations === 0 && act.purchases === 0) {
      alerts.push(`- **Belum Ada Konversi (${row.campaign_name}):** Spend ${formatInsightSpend(s)} dengan 0 lead/chat/purchase tercatat; cek event Pixel/CAPI atau kesesuaian landing page.`);
    }
  }
  if (alerts.length > 0) {
    lines.push('## Catatan & Sinyal Optimasi', '', ...alerts, '');
  }

  return lines.join('\n');
}

function loadRuntimeConfig(): RuntimeConfig {
  loadProjectEnv(process.cwd(), process.env);
  const token = String(process.env.META_ACCESS_TOKEN || '').trim();
  if (!token) {
    throw new Error('META_ACCESS_TOKEN is missing in .env or environment.');
  }
  const apiVersion = String(process.env.META_API_VERSION || DEFAULT_API_VERSION).trim();
  const rawAccount = String(process.env.META_AD_ACCOUNT_ID || '').trim();
  return {
    token,
    apiVersion,
    defaultAccountId: rawAccount ? normalizeAdAccountId(rawAccount) : ''
  };
}

function formatGraphError(status: number, body: MetaGraphErrorBody | string): string {
  if (typeof body === 'string') {
    return `Meta API HTTP ${status}: ${body}`;
  }
  const err = body?.error;
  if (!err) {
    return `Meta API HTTP ${status}: Unknown error`;
  }
  const parts = [`Meta API Error (${status}, code=${err.code ?? 'n/a'}`];
  if (err.error_subcode !== undefined) parts[0] += `, subcode=${err.error_subcode}`;
  parts[0] += `): ${err.message || 'Unknown message'}`;
  if (err.error_user_title) parts.push(`Title: ${err.error_user_title}`);
  if (err.error_user_msg) parts.push(`Detail: ${err.error_user_msg}`);
  return parts.join(' | ');
}

async function graphRequest<T>(
  cfg: RuntimeConfig,
  method: 'GET' | 'POST' | 'DELETE',
  endpoint: string,
  options: {
    params?: Record<string, string | number | boolean | undefined>;
    jsonBody?: Record<string, unknown>;
    formData?: FormData;
  } = {}
): Promise<T> {
  const cleanPath = endpoint.replace(/^\/+/, '');
  const url = new URL(`https://graph.facebook.com/${cfg.apiVersion}/${cleanPath}`);

  if (options.params) {
    for (const [k, v] of Object.entries(options.params)) {
      if (v !== undefined && v !== '') {
        url.searchParams.set(k, String(v));
      }
    }
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${cfg.token}`
  };
  let body: BodyInit | undefined;
  if (options.formData) {
    body = options.formData;
  } else if (options.jsonBody) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.jsonBody);
  }

  const res = await fetch(url.toString(), { method, headers, body });
  const text = await res.text();
  let parsed: unknown = text;
  try {
    parsed = JSON.parse(text);
  } catch {
    // Non-JSON response preserved as raw text for error formatting.
  }

  const accountUsage = res.headers.get('x-ad-account-usage');
  if (accountUsage) {
    try {
      const usageObj = JSON.parse(accountUsage) as { acc_id_util_pct?: number };
      if ((usageObj.acc_id_util_pct ?? 0) >= 80) {
        console.warn(`[meta-ads] Rate-limit warning: ad account quota at ${usageObj.acc_id_util_pct}%.`);
      }
    } catch {
      // Ignore unparseable header.
    }
  }

  if (!res.ok) {
    throw new Error(formatGraphError(res.status, parsed as MetaGraphErrorBody | string));
  }
  return parsed as T;
}

async function fetchPaginated<T>(
  cfg: RuntimeConfig,
  endpoint: string,
  params: Record<string, string | number | boolean | undefined>,
  maxRows = 200
): Promise<T[]> {
  const out: T[] = [];
  let nextPath: string | null = endpoint;
  let nextParams: Record<string, string | number | boolean | undefined> | undefined = params;

  while (nextPath && out.length < maxRows) {
    const page: { data?: T[]; paging?: { next?: string } } = await graphRequest<{
      data?: T[];
      paging?: { next?: string };
    }>(cfg, 'GET', nextPath, {
      params: nextParams
    });
    if (Array.isArray(page.data)) {
      out.push(...page.data);
    }
    if (!page.paging?.next || out.length >= maxRows) break;

    const nextUrl = new URL(page.paging.next);
    nextUrl.searchParams.delete('access_token');
    const prefix = `/${cfg.apiVersion}/`;
    nextPath = nextUrl.pathname.startsWith(prefix)
      ? nextUrl.pathname.slice(prefix.length)
      : nextUrl.pathname.replace(/^\/+/, '');
    const carried: Record<string, string> = {};
    for (const [k, v] of nextUrl.searchParams.entries()) {
      carried[k] = v;
    }
    nextParams = carried;
  }

  return out.slice(0, maxRows);
}

async function resolveAdAccount(cfg: RuntimeConfig, parsed: ParsedCliArgs): Promise<AdAccountInfo> {
  const explicit = getStringFlag(parsed, 'account') || cfg.defaultAccountId;
  const fields =
    'id,account_id,name,currency,timezone_name,account_status,min_daily_budget,amount_spent,spend_cap,business{id,name}';

  if (explicit) {
    const id = normalizeAdAccountId(explicit);
    return graphRequest<AdAccountInfo>(cfg, 'GET', id, { params: { fields } });
  }

  const accounts = await fetchPaginated<AdAccountInfo>(cfg, 'me/adaccounts', { fields, limit: 25 }, 25);
  if (accounts.length === 0) {
    throw new Error('No accessible Ad Accounts found for this System User Token. Assign an Ad Account in Business Settings.');
  }
  if (accounts.length > 1) {
    const list = accounts.map((a) => `${a.id} (${a.name || 'Unnamed'}, ${a.currency || '?'})`).join(', ');
    throw new Error(
      `Multiple Ad Accounts found: ${list}. Pass --account <act_id> or set META_AD_ACCOUNT_ID in .env.`
    );
  }
  return accounts[0];
}

function readJsonFile(filePath: string): Record<string, unknown> {
  if (!filePath) throw new Error('--file <payload.json> is required.');
  const abs = path.resolve(filePath);
  if (!fs.existsSync(abs)) throw new Error(`File not found: ${abs}`);
  const parsed = JSON.parse(fs.readFileSync(abs, 'utf8')) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`Payload in ${abs} must be a JSON object.`);
  }
  return parsed as Record<string, unknown>;
}

function writeOutputIfRequested(outPath: string, content: string): void {
  if (!outPath) return;
  const abs = path.resolve(outPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content, 'utf8');
  console.log(`[meta-ads] Saved output -> ${abs}`);
}

function printDryRunOrAssertConfirm(action: string, target: string, payload: Record<string, unknown>, confirm: boolean): boolean {
  if (!confirm) {
    console.log(`[meta-ads] DRY-RUN (${action}) -> ${target}`);
    console.log(JSON.stringify(payload, null, 2));
    console.log('\n[meta-ads] Pass --confirm to execute this write operation.');
    return false;
  }
  return true;
}

async function cmdWhoami(cfg: RuntimeConfig): Promise<void> {
  const me = await graphRequest<{ id: string; name?: string }>(cfg, 'GET', 'me', {
    params: { fields: 'id,name' }
  });
  const accounts = await fetchPaginated<AdAccountInfo>(
    cfg,
    'me/adaccounts',
    { fields: 'id,name,currency,account_status', limit: 25 },
    25
  );
  console.log(JSON.stringify({ apiVersion: cfg.apiVersion, systemUser: me, adAccountsCount: accounts.length, adAccounts: accounts }, null, 2));
}

async function cmdAccounts(cfg: RuntimeConfig): Promise<void> {
  const accounts = await fetchPaginated<AdAccountInfo>(
    cfg,
    'me/adaccounts',
    {
      fields:
        'id,account_id,name,currency,timezone_name,account_status,disable_reason,min_daily_budget,amount_spent,spend_cap,business{id,name}',
      limit: 50
    },
    50
  );
  const formatted = accounts.map((acc) => ({
    ...acc,
    min_daily_budget_display: acc.min_daily_budget ? formatCurrencyAmount(acc.min_daily_budget, acc.currency) : null,
    amount_spent_display: acc.amount_spent ? formatCurrencyAmount(acc.amount_spent, acc.currency) : null
  }));
  console.log(JSON.stringify(formatted, null, 2));
}

async function cmdPages(cfg: RuntimeConfig): Promise<void> {
  const pages = await fetchPaginated<Record<string, unknown>>(
    cfg,
    'me/accounts',
    { fields: 'id,name,category,instagram_business_account{id,username,name}', limit: 50 },
    50
  );
  console.log(JSON.stringify(pages, null, 2));
}

async function cmdPixels(cfg: RuntimeConfig, parsed: ParsedCliArgs): Promise<void> {
  const account = await resolveAdAccount(cfg, parsed);
  const pixels = await fetchPaginated<Record<string, unknown>>(
    cfg,
    `${account.id}/adspixels`,
    { fields: 'id,name,creation_time,last_fired_time,is_unavailable', limit: 25 },
    25
  );
  console.log(JSON.stringify({ accountId: account.id, pixels }, null, 2));
}

async function cmdListObjects(
  cfg: RuntimeConfig,
  parsed: ParsedCliArgs,
  kind: 'campaigns' | 'adsets' | 'ads'
): Promise<void> {
  const account = await resolveAdAccount(cfg, parsed);
  const limit = Number(getStringFlag(parsed, 'limit', '25')) || 25;
  const statusFilter = getStringFlag(parsed, 'status', 'ALL').toUpperCase();

  const fieldMap: Record<typeof kind, string> = {
    campaigns: 'id,name,objective,status,effective_status,daily_budget,lifetime_budget,buying_type,created_time,updated_time',
    adsets: 'id,name,campaign_id,status,effective_status,optimization_goal,billing_event,daily_budget,lifetime_budget,start_time,end_time,targeting',
    ads: 'id,name,adset_id,campaign_id,status,effective_status,creative{id,name,title,body,object_story_spec},preview_shareable_link,created_time'
  };

  let endpoint = `${account.id}/${kind}`;
  if (kind === 'adsets' && getStringFlag(parsed, 'campaign')) {
    endpoint = `${getStringFlag(parsed, 'campaign')}/adsets`;
  } else if (kind === 'ads' && getStringFlag(parsed, 'adset')) {
    endpoint = `${getStringFlag(parsed, 'adset')}/ads`;
  }

  const params: Record<string, string | number | boolean | undefined> = {
    fields: fieldMap[kind],
    limit
  };
  if (statusFilter !== 'ALL') {
    params.effective_status = JSON.stringify([statusFilter]);
  }

  const rows = await fetchPaginated<Record<string, unknown>>(cfg, endpoint, params, limit);
  console.log(JSON.stringify({ accountId: account.id, currency: account.currency, count: rows.length, data: rows }, null, 2));
}

async function cmdTargeting(cfg: RuntimeConfig, parsed: ParsedCliArgs): Promise<void> {
  const q = getStringFlag(parsed, 'q');
  if (!q) throw new Error('--q <search term> is required.');
  const type = getStringFlag(parsed, 'type', 'adinterest');
  const limit = Number(getStringFlag(parsed, 'limit', '15')) || 15;
  const country = getStringFlag(parsed, 'country');

  const params: Record<string, string | number | boolean | undefined> = {
    type,
    q,
    limit
  };
  if (country) {
    params.location_types = JSON.stringify(['country', 'region', 'city']);
    params.country_code = country;
  }

  const res = await graphRequest<{ data?: unknown[] }>(cfg, 'GET', 'search', { params });
  console.log(JSON.stringify(res.data || [], null, 2));
}

function buildInsightsParams(parsed: ParsedCliArgs): {
  params: Record<string, string | number | boolean | undefined>;
  presetLabel: string;
} {
  const level = getStringFlag(parsed, 'level', 'campaign');
  const preset = getStringFlag(parsed, 'preset', 'last_7d');
  const since = getStringFlag(parsed, 'since');
  const until = getStringFlag(parsed, 'until');
  const increment = getStringFlag(parsed, 'time-increment');
  const breakdowns = getStringFlag(parsed, 'breakdowns');
  const limit = Number(getStringFlag(parsed, 'limit', '100')) || 100;

  const fields = [
    'campaign_id',
    'campaign_name',
    'adset_id',
    'adset_name',
    'ad_id',
    'ad_name',
    'date_start',
    'date_stop',
    'spend',
    'impressions',
    'reach',
    'frequency',
    'clicks',
    'inline_link_clicks',
    'ctr',
    'inline_link_click_ctr',
    'cpc',
    'cpm',
    'actions',
    'action_values',
    'cost_per_action_type'
  ].join(',');

  const params: Record<string, string | number | boolean | undefined> = {
    level,
    fields,
    limit
  };

  let presetLabel = preset;
  if (since && until) {
    params.time_range = JSON.stringify({ since, until });
    presetLabel = `${since} s/d ${until}`;
  } else {
    params.date_preset = preset;
  }
  if (increment) params.time_increment = increment;
  if (breakdowns) params.breakdowns = breakdowns;

  return { params, presetLabel };
}

async function cmdInsights(cfg: RuntimeConfig, parsed: ParsedCliArgs): Promise<void> {
  const account = await resolveAdAccount(cfg, parsed);
  const { params } = buildInsightsParams(parsed);
  const rows = await fetchPaginated<InsightRow>(cfg, `${account.id}/insights`, params, 250);
  const out = getStringFlag(parsed, 'out');

  if (out) {
    const content = out.toLowerCase().endsWith('.csv')
      ? toCsv(rows)
      : JSON.stringify({ accountId: account.id, currency: account.currency, data: rows }, null, 2);
    writeOutputIfRequested(out, content);
  }
  console.log(JSON.stringify({ accountId: account.id, currency: account.currency, count: rows.length, data: rows }, null, 2));
}

async function cmdReport(cfg: RuntimeConfig, parsed: ParsedCliArgs): Promise<void> {
  const account = await resolveAdAccount(cfg, parsed);
  const { params, presetLabel } = buildInsightsParams(parsed);

  const [accountRows, campaignRows, dailyRows] = await Promise.all([
    fetchPaginated<InsightRow>(cfg, `${account.id}/insights`, { ...params, level: 'account', time_increment: undefined }, 10),
    fetchPaginated<InsightRow>(cfg, `${account.id}/insights`, { ...params, level: 'campaign', time_increment: undefined }, 100),
    fetchPaginated<InsightRow>(cfg, `${account.id}/insights`, { ...params, level: 'account', time_increment: '1' }, 90)
  ]);

  const markdown = buildInsightsReportMarkdown({
    account,
    presetLabel,
    accountRows,
    campaignRows,
    dailyRows
  });

  const out = getStringFlag(parsed, 'out');
  writeOutputIfRequested(out, markdown);
  console.log(markdown);
}

async function cmdUploadImage(cfg: RuntimeConfig, parsed: ParsedCliArgs): Promise<void> {
  const account = await resolveAdAccount(cfg, parsed);
  const filePath = getStringFlag(parsed, 'file');
  if (!filePath) throw new Error('--file <image_path> is required.');
  const abs = path.resolve(filePath);
  if (!fs.existsSync(abs)) throw new Error(`Image file not found: ${abs}`);
  const confirm = getBoolFlag(parsed, 'confirm');

  if (!printDryRunOrAssertConfirm('upload-image', `${account.id}/adimages`, { file: abs }, confirm)) {
    return;
  }

  const buffer = fs.readFileSync(abs);
  const formData = new FormData();
  formData.append('filename', new Blob([buffer]), path.basename(abs));

  const res = await graphRequest<Record<string, unknown>>(cfg, 'POST', `${account.id}/adimages`, { formData });
  console.log(JSON.stringify(res, null, 2));
}

async function cmdCreateObject(
  cfg: RuntimeConfig,
  parsed: ParsedCliArgs,
  resource: 'campaigns' | 'adsets' | 'adcreatives' | 'ads'
): Promise<void> {
  const account = await resolveAdAccount(cfg, parsed);
  const rawPayload = readJsonFile(getStringFlag(parsed, 'file'));
  const safePayload =
    resource === 'adcreatives'
      ? rawPayload
      : validateWritePayload(rawPayload, {
          allowActive: false,
          requireSpecialAdCategories: resource === 'campaigns'
        });

  if (account.min_daily_budget && typeof safePayload.daily_budget === 'number') {
    if (safePayload.daily_budget < account.min_daily_budget) {
      throw new Error(
        `daily_budget (${formatCurrencyAmount(safePayload.daily_budget, account.currency)}) is below account minimum (${formatCurrencyAmount(account.min_daily_budget, account.currency)}).`
      );
    }
  }

  const confirm = getBoolFlag(parsed, 'confirm');
  const endpoint = `${account.id}/${resource}`;
  if (!printDryRunOrAssertConfirm(`create-${resource}`, endpoint, safePayload, confirm)) {
    return;
  }

  const res = await graphRequest<Record<string, unknown>>(cfg, 'POST', endpoint, { jsonBody: safePayload });
  console.log(JSON.stringify(res, null, 2));
}

async function cmdSetStatus(cfg: RuntimeConfig, parsed: ParsedCliArgs): Promise<void> {
  const id = getStringFlag(parsed, 'id');
  const status = getStringFlag(parsed, 'status').toUpperCase();
  if (!id) throw new Error('--id <object_id> is required.');
  if (status !== 'PAUSED' && status !== 'ACTIVE') {
    throw new Error('--status must be PAUSED or ACTIVE.');
  }

  const confirm = getBoolFlag(parsed, 'confirm');
  const payload = { status };
  if (!printDryRunOrAssertConfirm('set-status', id, payload, confirm)) {
    return;
  }
  const res = await graphRequest<Record<string, unknown>>(cfg, 'POST', id, { jsonBody: payload });
  console.log(JSON.stringify(res, null, 2));
}

async function cmdCall(cfg: RuntimeConfig, parsed: ParsedCliArgs): Promise<void> {
  const methodRaw = (parsed.positionals[1] || '').toUpperCase();
  const endpoint = parsed.positionals[2] || '';
  if (!['GET', 'POST', 'DELETE'].includes(methodRaw) || !endpoint) {
    throw new Error('Usage: call <GET|POST|DELETE> <endpoint> [--param key=val] [--file payload.json] [--confirm]');
  }
  const method = methodRaw as 'GET' | 'POST' | 'DELETE';
  const params = parseKeyValuePairs(parsed.multiFlags.param || []);
  const fileFlag = getStringFlag(parsed, 'file');
  const jsonBody = fileFlag ? readJsonFile(fileFlag) : undefined;

  if (method !== 'GET') {
    const confirm = getBoolFlag(parsed, 'confirm');
    if (jsonBody && String(jsonBody.status || '').toUpperCase() === 'ACTIVE' && !getBoolFlag(parsed, 'allow-active')) {
      throw new Error('Safety Guard: Passing status="ACTIVE" via raw call requires explicit --allow-active alongside --confirm.');
    }
    if (!printDryRunOrAssertConfirm(`call ${method}`, endpoint, { params, jsonBody }, confirm)) {
      return;
    }
  }

  const res = await graphRequest<unknown>(cfg, method, endpoint, { params, jsonBody });
  console.log(JSON.stringify(res, null, 2));
}

async function main(): Promise<void> {
  const parsed = parseCliArgs(process.argv.slice(2));
  const subcommand = parsed.positionals[0];

  if (!subcommand || subcommand === '--help' || subcommand === '-h') {
    printUsage();
    return;
  }

  const cfg = loadRuntimeConfig();

  switch (subcommand) {
    case 'whoami':
      await cmdWhoami(cfg);
      break;
    case 'accounts':
      await cmdAccounts(cfg);
      break;
    case 'pages':
      await cmdPages(cfg);
      break;
    case 'pixels':
      await cmdPixels(cfg, parsed);
      break;
    case 'campaigns':
      await cmdListObjects(cfg, parsed, 'campaigns');
      break;
    case 'adsets':
      await cmdListObjects(cfg, parsed, 'adsets');
      break;
    case 'ads':
      await cmdListObjects(cfg, parsed, 'ads');
      break;
    case 'targeting':
      await cmdTargeting(cfg, parsed);
      break;
    case 'insights':
      await cmdInsights(cfg, parsed);
      break;
    case 'report':
      await cmdReport(cfg, parsed);
      break;
    case 'upload-image':
      await cmdUploadImage(cfg, parsed);
      break;
    case 'create-campaign':
      await cmdCreateObject(cfg, parsed, 'campaigns');
      break;
    case 'create-adset':
      await cmdCreateObject(cfg, parsed, 'adsets');
      break;
    case 'create-creative':
      await cmdCreateObject(cfg, parsed, 'adcreatives');
      break;
    case 'create-ad':
      await cmdCreateObject(cfg, parsed, 'ads');
      break;
    case 'set-status':
      await cmdSetStatus(cfg, parsed);
      break;
    case 'call':
      await cmdCall(cfg, parsed);
      break;
    default:
      throw new Error(`Unknown subcommand "${subcommand}". Run with --help for usage.`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((err: unknown) => {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[meta-ads] ${msg}`);
    process.exit(1);
  });
}
