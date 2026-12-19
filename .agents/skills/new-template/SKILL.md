---
name: new-template
description: >-
  Use when creating a new invitation template/theme (`/new-template`), cloning from
  an existing base template, porting reference layouts, and wiring into the catalog.
---

# New Invitation Template Workflow (`/new-template`)

Standardizes template creation from reference layout to catalog release while preventing CSS leaks and mobile/animation regressions.

## 1. Scaffold the Template Folder
Pick the closest existing base (`noir`, `allure`, `nocturne`, `serenade`, `memoire`) and scaffold:
```powershell
npx tsx tools/scaffold-template.ts --name <template-key> --base <base-key>
```
If the final template name is not chosen yet, use a temporary kebab-case key and rename cleanly before release.

## 2. Port Reference Layout & Verify Parity
1. Preserve Senadda's shared behaviors and components:
   - `BaseLayout` with `templateClass="template-<key>"`
   - `data-template-*` JS hooks (`data-template-cover`, `data-template-open`, etc.)
   - Shared components where applicable: `FgLogoCredit`, `ParentLines`, `GiftCard`, `AudioToggle`, Fancybox lightbox, `hideGuestWithoutTo`, dynamic `heroEyebrow`, `heroVideoEnabled` / `coverSlideshowEnabled`.
2. Capture section screenshots across `mobile` (`375x812`) and `desktop` (`1440x900`) using `/ui-check`:
   ```powershell
   node tools/pw-verify.mjs --url http://localhost:4321/preview/<template-key> --open-cover --sections
   ```

## 3. Enforce Senadda CSS, Animation & Content Standards
- Scope **all** CSS strictly under `body.template-<key>` (zero un-scoped selectors, zero inline `style="..."` clutter).
- Wrap `:hover` effects in `@media (hover: hover) and (pointer: fine)` and set `-webkit-tap-highlight-color: transparent`.
- Avoid unguarded `100vh` on mobile background layers.
- Ensure reveal animations are sequential/staggered at smooth wedding pacing without abrupt `opacity: 0` dips or layout shift.
- Ensure preview data uses dummy/non-PII details, `13:00 WITA - Selesai` time format, and `media.senadda.id` (no local preview gallery duplicates or `supabase.co/storage`).

## 4. Register in Catalog (When Ready to Publish)
1. Add cover mockup at `src/templates/<template-key>/assets/cover.webp`.
2. Register the template key/price/order in `src/services/platform-settings.ts` and `imageMap` in `src/components/landing/LandingPage.astro` (note `special-deal` and `flash-sale` inherit automatically via `LandingPage.astro`).
3. Run `npm run verify` and `/ui-check` before proposing commit.
