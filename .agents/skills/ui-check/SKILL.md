---
name: ui-check
description: >-
  Use when inspecting layout, responsive breakpoints, console errors, broken media,
  or visual regressions on landing pages, dashboard views, or invitation templates
  (`/ui-check`). Runs the standardized Playwright multi-viewport QA runner.
---

# Standardized UI & Responsive QA (`/ui-check`)

Default Playwright verification procedure replacing ad-hoc scripts in `scratch/`.

## 1. Run Multi-Viewport Verification
Run `tools/pw-verify.mjs` across `mobile` (`375x812`), `tablet` (`768x1024`), and `desktop` (`1440x900`):

- **Public page / landing / template preview**:
  ```powershell
  node tools/pw-verify.mjs --url http://localhost:4321/preview/<template> --open-cover --sections
  ```
- **Dashboard / admin pages** (reads `DASHBOARD_PASSWORD` from `.env`):
  ```powershell
  node tools/pw-verify.mjs --url http://localhost:4321/dashboard --auth-admin
  ```
- **Multiple routes**:
  ```powershell
  node tools/pw-verify.mjs --urls http://localhost:4321/,http://localhost:4321/special-deal,http://localhost:4321/flash-sale
  ```

## 2. Inspect Results & Visual Guards
Verify the JSON summary reports:
- `httpStatus < 400`
- `horizontalOverflow: false` (`overflowDelta === 0` at `375`, `768`, and `1440`)
- `consoleErrors: []` and `pageErrors: []`
- `brokenImages: []` and `stuckAnimated: 0`

When debugging CSS/template edits, also confirm manually in SCSS:
- Hover rules are wrapped in `@media (hover: hover) and (pointer: fine)` with `-webkit-tap-highlight-color: transparent`.
- Fixed backgrounds/heroes avoid unguarded `100vh` mobile URL-bar jump.

## 3. Visual Inspection
Read generated screenshots inside `scratch/pw-verify/` via `read_file` whenever checking spacing, typography, alignment, or visual parity against a reference.
