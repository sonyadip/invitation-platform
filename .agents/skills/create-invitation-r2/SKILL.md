---
name: create-invitation-r2
description: >-
  Use this skill whenever the user asks to create a new wedding/metatah invitation,
  upload invitation photos/audio/logos, or update media assets on an existing invitation
  (including from remote Antigravity sessions). Ensures all assets are uploaded exclusively
  to Cloudflare R2 (media.senadda.id) and never to Supabase Storage.
---

# Create & Update Invitations (Cloudflare R2 Only)

Follow this procedure for every new invitation or media update so zero assets land in Supabase Storage and Supabase Cached Egress stays minimal.

## Non-Negotiable Rules

1. **Cloudflare R2 Only**: All media assets (`hero`, `og`, `couple`, `gallery`, `slider`, `closing`, `event`, `countdown`, `rsvp`, `fg-logo`, `music`) MUST be hosted at `https://media.senadda.id/<slug>/<scope>/<filename>`.
2. **Never use Supabase Storage**: Never upload to `supabase.co/storage` and never pass `https://*.supabase.co/storage/v1/object/public/...` URLs into `POST /api/admin/invitations` or `PATCH /api/admin/invitations/<slug>`.
3. **Never bypass R2**: Do not set `ALLOW_SUPABASE_STORAGE_FALLBACK=true` or `USE_R2_STORAGE=false`.

## Workflow

### Step 1: Upload Media to Cloudflare R2

Choose the available path:

- **Option A — Admin Media API** (`POST /api/admin/media`):
  - Send `multipart/form-data` with `Authorization: Bearer $ADMIN_API_TOKEN`, fields `slug`, `scope` (`hero`, `og`, `couple`, `gallery`, `closing`, `event`, `countdown`, `rsvp`, `fg-logo`, `music`), and `files` (or `file`).
  - **Check the response URLs immediately**: Every `url` MUST start with `https://media.senadda.id/`.
  - If the API returns HTTP `503` (`R2RequiredError`), Cloudflare Workers production is missing the `MEDIA_BUCKET` binding or R2 secrets (`R2_*`). **Do not fall back to Supabase Storage.** Use Option B if local `.env` has R2 credentials, or report the missing Cloudflare R2 binding/secrets.

- **Option B — Direct R2 Upload (Local / Node Script with `.env`)**:
  - Use `uploadToR2(key, buffer, contentType)` from `src/services/r2-storage.ts` (or `@aws-sdk/client-s3` with `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME=senadda-media`, `CacheControl: 'public, max-age=31536000, immutable'`).
  - Construct the canonical URL: `https://media.senadda.id/${slug}/${scope}/${cleanFilename}`.

### Step 2: Create or Update the Invitation Record

- **Create**: `POST /api/admin/invitations` (JSON body with `slug`, `brideName`, `groomName`, `brideFullName`, `groomFullName`, `template`, `status`, `events`, `musicUrl`, `assets`, `galleryImageUrls`, etc.).
- **Update**: `PATCH /api/admin/invitations/<slug>`.
- All media URL fields (`musicUrl`, `assets.*`, `galleryImageUrls`, `gifts[].qrisUrl`) must use the `https://media.senadda.id/...` URLs from Step 1.
- **No Cover Photo in Background Slider**: Never place the cover photo (`coverImage` / `heroImage`) inside `assets.sliderImages` or `assets.bgSliderImages` on any new invitation. Always populate `sliderImages` with non-cover photos only (and on Nocturne, keep `gallery-grid` curated to at most 8 distinct pose/background photos while moving remaining non-cover photos into `assets.sliderImages`).

### Step 3: Verify Live Output

1. Fetch the live page (`https://senadda.id/<slug>`) and verify HTTP `200`.
2. Confirm zero `supabase.co/storage` or `/storage/v1/object/public/` URLs exist in the rendered HTML or DB rows.
3. Confirm every `https://media.senadda.id/...` image and audio asset returns HTTP `200` and renders cleanly across mobile (`375x812`), tablet (`768x1024`), and desktop (`1440x900`).
