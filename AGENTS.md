# Project Rules & Invitation Media Guidelines

These rules apply to all agents (including local and remote Antigravity sessions) working in this repository.

## 1. Media Storage Policy (Cloudflare R2 Only — Never Supabase Storage)
- **ALL** invitation media (hero/cover, OG thumbnail, couple photos, gallery, slider, closing, event, countdown, RSVP, FG partner logos, background audio MP3, video) **MUST** be uploaded to **Cloudflare R2** (`senadda-media` bucket, public CDN domain `https://media.senadda.id`).
- **NEVER** upload new media to Supabase Storage (`invitation-images` bucket) and **NEVER** save `https://*.supabase.co/storage/v1/object/public/...` URLs into any database table (`weddings`, `invitation_settings`, `gallery_images`, `gift_accounts`, `fg_partners`).
- Do **NOT** set `ALLOW_SUPABASE_STORAGE_FALLBACK=true` or `USE_R2_STORAGE=false`.

## 2. Creating or Updating Invitations (API / Script Workflow)
1. **Upload media first via Cloudflare R2**:
   - **Preferred (Admin API)**: `POST /api/admin/media` with `Authorization: Bearer <ADMIN_API_TOKEN>` and `multipart/form-data` (`slug`, `scope`, `files`).
     - Verify every returned `url` starts with `https://media.senadda.id/`.
     - If `POST /api/admin/media` returns `503` (R2 not configured on that server runtime), **STOP** and either deploy the `MEDIA_BUCKET` R2 binding / R2 secrets to Cloudflare Workers or run uploads locally with `.env` R2 credentials via `uploadToR2()` (`src/services/r2-storage.ts`) — **never** bypass into Supabase Storage.
   - **Direct script upload**: Use `uploadToR2()` from `src/services/r2-storage.ts` (or `@aws-sdk/client-s3` against `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com`, bucket `senadda-media`, `CacheControl: 'public, max-age=31536000, immutable'`).
   - Standard object key structure:
     - `<slug>/hero/...`, `<slug>/og/...`, `<slug>/couple/...`, `<slug>/gallery/...`, `<slug>/closing/...`, `<slug>/event/...`, `<slug>/fg-logo/...`, `<slug>/music/...`
2. **Create / patch invitation metadata**:
   - `POST /api/admin/invitations` or `PATCH /api/admin/invitations/<slug>` using the `https://media.senadda.id/...` URLs returned in step 1.
   - `POST /api/admin/invitations` and `createInvitation()` enforce R2 and reject `*.supabase.co/storage/...` URLs.
   - **Background Slider Policy (No Cover Photo)**: Never include the cover photo (`coverImage` / `heroImage`) inside `assets.sliderImages` or `assets.bgSliderImages` for any new invitation; background sliders must only use non-cover photos (and for templates with a curated gallery grid + image slider such as Nocturne, keep `gallery-grid` curated to max 8 distinct pose/background photos and put the remaining non-cover photos into `assets.sliderImages`).
3. **Post-creation verification**:
   - Confirm the live invitation URL (`https://senadda.id/<slug>`) returns HTTP `200`, all image/audio URLs in HTML point to `https://media.senadda.id/...` (zero `supabase.co/storage` URLs), and assets load with HTTP `200`.

## 3. Reference Documentation
- Architecture & endpoints: `docs/MAINTENANCE.md`
- R2 upload implementation: `src/services/r2-storage.ts`, `src/services/dashboard-crud.ts`, `src/services/admin-api.ts`
- Worker bindings: `wrangler.jsonc` (`MEDIA_BUCKET` -> `senadda-media`)
