---
name: meta-ads
description: >-
  Connects to Meta Marketing API (Graph API v27.0) via local System User Token
  to inspect Ad Accounts, Pages, Pixels, Insights analytics, generate reports,
  research targeting, and safely draft Campaigns/Ad Sets/Creatives/Ads in
  PAUSED state.
---

# Meta Ads Manager Operations (`tools/meta-ads.ts`)

## Security & Budget Safeguards (Mandatory)
1. **Never read, echo, or log `META_ACCESS_TOKEN`.** The tool reads `.env` internally and sends `Authorization: Bearer` headers.
2. **All created Campaigns, Ad Sets, and Ads MUST stay `PAUSED`.** Never pass `status: "ACTIVE"` during creation; only activate via `set-status` after explicit user confirmation.
3. **Verify Currency Offset Before Budgeting:** Always check `accounts` output (`currency` and `min_daily_budget`) before building an Ad Set payload. Zero-decimal currencies (`IDR`) use offset `1` (e.g., `100000` = Rp 100.000), while `USD` uses offset `100`.
4. **Dry-Run First:** Every write command (`upload-image`, `create-*`, `set-status`, `call POST`) prints a dry-run preview unless `--confirm` is passed. Always inspect and present the dry-run payload to the user before passing `--confirm`.

## Discovery & Analytics Workflow
1. Verify connectivity and account currency/timezone:
   ```powershell
   npx tsx tools/meta-ads.ts whoami
   npx tsx tools/meta-ads.ts accounts
   npx tsx tools/meta-ads.ts pages
   npx tsx tools/meta-ads.ts pixels
   ```
2. Pull Insights or generate a Markdown report:
   ```powershell
   npx tsx tools/meta-ads.ts insights --level campaign --preset last_7d
   npx tsx tools/meta-ads.ts insights --level ad --preset last_30d --breakdowns publisher_platform,platform_position --out scratch/meta-ads-placements.csv
   npx tsx tools/meta-ads.ts report --preset last_7d --out scratch/meta-ads-report.md
   ```
3. Explore targeting options before drafting Ad Sets:
   ```powershell
   npx tsx tools/meta-ads.ts targeting --q "pernikahan" --type adinterest --limit 15
   npx tsx tools/meta-ads.ts targeting --q "Bali" --type adgeolocation --country ID
   ```

## Campaign Creation Workflow (PAUSED Drafts)
1. Upload local creative image (`--confirm` after reviewing path):
   ```powershell
   npx tsx tools/meta-ads.ts upload-image --file path/to/creative.jpg --confirm
   ```
2. Write JSON payload files under `scratch/` (never commit scratch payloads) and preview each step before `--confirm`:
   - `create-campaign --file scratch/campaign.json` (verify `objective` & `special_ad_categories: []`)
   - `create-adset --file scratch/adset.json` (verify `daily_budget` in account currency unit, `optimization_goal`, `targeting`)
   - `create-creative --file scratch/creative.json` (verify `object_story_spec.page_id`, `link_data` or `video_data`)
   - `create-ad --file scratch/ad.json` (verify `adset_id`, `creative.creative_id`, `status: "PAUSED"`)
3. For any custom Graph API v27.0 exploration not covered by built-in subcommands:
   ```powershell
   npx tsx tools/meta-ads.ts call GET act_<ID>/reachestimate --param targeting_spec='...'
   ```
