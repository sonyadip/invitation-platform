---
name: ship
description: >-
  Use when the user asks to audit, verify, commit, push, or deploy changes safely
  (`/ship`), especially when live client invitations must remain unbroken. Runs
  typecheck, unit checks, production build, WIP file screening, commit message
  generation, and post-deploy live checks.
---

# Safe Release & Post-Deploy Pipeline (`/ship`)

Automates Senadda's release checklist while strictly honoring Git confirmation rules.

## 1. Screen Working Tree, WIP & Live Blast Radius
1. Run `git status -s`, `git diff --stat`, and the live-impact detector:
   ```powershell
   npx tsx tools/client-ops.ts check-impact
   ```
2. Explicitly check for unfinished/experimental work (e.g. WIP template folders or scratch files) and warn the user if any unrelated files are modified or staged.
3. If `check-impact` reports `hasLiveImpact: true` (changes to templates, layouts, shared helpers, APIs, DB migrations, or global settings), show a **Live-Impact Warning** listing the modified files, affected templates, and active `published` slugs sharing the single DB.

## 2. Run Full Local Verification Gate
Run the unified project gate:
```powershell
npm run verify
```
This runs:
- `tsc --noEmit` (must pass with `0` errors)
- `node tools/run-checks.mjs` (runs every `scripts/check-*.ts` and `tools/check-toolkit.ts`)
- `npm run build` (must exit `0`)

## 3. Live-Safety & Code Quality Scan
1. Verify modified template/service/DB files are backward-compatible with active `published` invitations (opt-in defaults, null-safe fallbacks).
2. Confirm zero `supabase.co/storage/v1/object/public/` URLs, mojibake, decorative dividers, or zombie code in the diff (`git diff` / `git diff --staged`).
3. If DB migrations exist under `db/migrations/`, remind the user whether the SQL has been run in production Supabase before pushing code that depends on it.

## 4. Commit Message & Confirmation Gate
- Generate a Conventional Commit message (English only, 50/72 rule, no AI co-author tags) following `~/.gemini/config/skills/commit-msg/SKILL.md` when available (or standard Conventional Commits v1.0.0 rules otherwise) based on staged changes (or explain exact files to stage if staging is empty).
- **STOP and ask explicit user confirmation** before executing any `git add`, `git commit`, or `git push`.

## 5. Post-Deploy Live Verification
Once pushed/deployed, verify production health:
```powershell
npx tsx tools/client-ops.ts audit-live
```
Report exact pass/fail counts, checked slugs, and any asset or HTTP anomalies.
