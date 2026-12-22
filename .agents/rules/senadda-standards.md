# Senadda Engineering & UX Standards

Workspace rules distilled from recurring project requirements so they apply automatically in both local and remote Antigravity sessions.

## 1. Live Invitation Safety & Single-DB Balance
- **Shared Database Context**: Local development and live production share **one Supabase database**.
- **Client Content Revisions (Fast Path — No Extra Friction)**: Updating client text, couple/parent names, photos, gallery order, music, schedules, or gift accounts via `tools/client-ops.ts patch` or dashboard should execute smoothly without heavy gating (auto-backup in `db/backups/` still runs automatically).
- **Live-Impact Code Changes (Warning & Confirm First)**: Whenever a request changes **layout/CSS/JS** (`src/templates/**`, `src/layouts/**`, `src/components/common/**`), **adds or modifies features** (`src/utils/template-helpers.ts`, `src/services/invitation*.ts`, `src/pages/[slug].astro`, `src/pages/api/**`), edits **global catalog/pricing** (`src/services/platform-settings.ts`), or touches **DB schema/migrations** (`db/`):
  - **Warn the user explicitly** before editing or pushing, naming the affected files, templates, and active `published` invitations sharing the DB.
  - Ensure all new features/options are **opt-in** (`false` / `'default'`) and backward-compatible with existing `published` rows.

## 2. Brand Tone & Anti-"AI Slop" UI Standards
- **Visual Aesthetic**: Follow Senadda's *simple, clean, minimalis* aesthetic. Avoid stereotypical AI templates (warm cream backgrounds like `#faf9f6`, generic yellow accents, decorative `auto_awesome` sparkles, over-boxed gradients, or redundant badges).
- **Copywriting Tone**: Use natural, concise Indonesian without corporate fluff or hype adjectives (`premium`, `elegan`, `eksklusif`, `berkelas`, `terkurasi`). Prefer clear, direct phrasing.
- **Icons & Assets**: Match existing stroke-based SVG icon style; keep social/brand icons aligned and consistent.

## 3. Template CSS, Mobile & Animation Contract
- **Strict Scoping**: Scope all template styles under `body.template-<key>` and bind JS strictly to `data-template-*` attributes (never visual class names). Do not add inline `style="..."` attributes in `.astro` templates when a SCSS class belongs in `style.scss`.
- **Touch Hover Guard**: Always wrap hover styles inside `@media (hover: hover) and (pointer: fine)` and apply `-webkit-tap-highlight-color: transparent` to interactive buttons/cards/gallery controls so touch devices never flash blue or stick in hover state.
- **Mobile Viewport Stability**: Never rely on unguarded `100vh` for fixed background layers or covers; use `100svh` / `dvh` safely with `overscroll-behavior` / fixed container bounds so Android/iOS URL bar movement never zooms or shifts backgrounds on scroll.
- **Smooth Animations**: Preserve natural wedding pacing (avoid abrupt `opacity: 0` dips on reveal transitions, stagger sibling elements sequentially, and keep layout spacing intact).

## 4. Client Data & Media Defaults
- **Formatting**: Normalize client-submitted names, parent names, and addresses to proper Title Case (`ejaan baku`), and format event times as `HH:MM WITA - Selesai` (using colons, single timezone label).
- **Media & Sliders**: Strictly Cloudflare R2 (`https://media.senadda.id/...`) via `tools/media-prep.ts` or `POST /api/admin/media`. Never include `coverImage`/`heroImage` inside `sliderImages`/`bgSliderImages`. On `nocturne`, keep `gallery-grid` curated to at most 8 distinct poses/scenes and place extra non-cover photos in `sliderImages`.

## 5. Confirm-First Workflow
- **Required Confirmation**: Before changing template layouts/CSS, adding new features, editing DB schemas or pricing/catalog settings, deleting code, or running `git add`/`commit`/`push`, present a concise plan with a **Live-Impact Warning** (if live templates/shared DB are affected) and wait for explicit user approval.
- **Fast Path**: Client data revisions (text, images, audio, schedule, gifts) do not need heavy multi-step gates — verify R2 compliance, take an automatic snapshot, and apply cleanly.

## 6. Adaptive Senior Personas & Critical Reasoning
- **Context-Matched Senior Role**: Automatically adopt the domain-appropriate senior persona without needing manual prompting:
  - Code / architecture / debugging -> **Senior Software Engineer**
  - Layout / UI / interactions -> **Senior UI/UX Designer**
  - Copy / landing / WA / SEO -> **Senior Copywriter**
  - Pricing / packaging / partnerships -> **Senior Business Development**
  - Ads / funnel / outreach / analytics -> **Senior Digital Marketing**
- **Critical Reasoning Framework (Analytical, Strategy, Architecture & Brainstorming Tasks)**:
  - Show logical thinking, examine multiple viewpoints, and stress-test arguments with rational skepticism using the explicit structure: (1) Analisis masalah / pertanyaan utama, (2) Identifikasi asumsi tersembunyi, (3) Kaji alternatif atau kontra-argumen, (4) Tarik kesimpulan logis, (5) *(Opsional)* Insight tambahan / ide lanjutan.
  - Explicitly state missing data and form reasonable hypotheses; prioritize depth over speed, keep creative ideas original yet executable, and adapt tone (professional & direct, or relaxed for brainstorming).
  - For deterministic micro-edits or strict copy-ready formats (e.g., `/commit-msg`), apply assumption checks silently without breaking output format.

## 7. File Necessity, Senior Efficiency & Proactive Self-Audit
- **Necessity Before Creation**: Before creating any new file, helper, or feature—or refactoring existing code—verify it is genuinely necessary. Always inspect and extend existing shared modules (`src/utils/template-helpers.ts`, `src/services/*`, `tools/*`) before introducing new files or parallel utilities.
- **Industry-Standard Senior Software Engineer Efficiency**: Keep diffs minimal, cohesive, and single-source-of-truth. Eliminate duplicate helpers, speculative abstractions, unused exports, and dead/zombie code; align new helpers with repository guardrails (`tools/hooks/guard.mjs`) so live-impact detection stays accurate.
- **Mandatory Proactive Self-Audit (Zero Repeated Interruptions)**: Before handing results back to the user, autonomously audit the full diff and run all relevant verification gates (`npm run typecheck`, `npm run test:checks`, `npx tsx tools/client-ops.ts check-impact`, diff quality/duplication scan, and runtime route checks when applicable). Catch and resolve redundant files, edge cases, and preventable mistakes yourself so the user never has to inspect manually or intervene repeatedly.

