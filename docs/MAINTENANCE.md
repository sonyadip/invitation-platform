# Maintenance Guide

This guide explains which files to update when adding data, fields, templates, or endpoints.

## Data Flow

```text
Supabase tables
  -> src/services/invitation.ts
  -> src/types/index.ts
  -> src/pages/[slug].astro
  -> src/templates/{template}/
```

`src/pages/[slug].astro` only controls the render flow. Supporting logic lives in services and helpers so the page does not become crowded.

## Add Invitation Data

When adding new rows only, update:

- `seed.sql` for local sample data.
- The related Supabase table for production data.

When adding a new column, update:

- `schema.sql` for the database structure.
- `seed.sql` for sample data.
- `src/types/index.ts` so TypeScript knows the new field.
- `src/services/invitation.ts` if the field needs parsing or normalization.
- Any template that renders the field, for example `src/templates/noir/NoirTemplate.astro`.

## Media & Image Uploads (Cloudflare R2)

All new invitation media uploads (images, SVG logos, and audio) **must** go to **Cloudflare R2** (`senadda-media` bucket, served at `https://media.senadda.id`) via `storeMediaObject()` in `src/services/dashboard-crud.ts` and `src/services/r2-storage.ts`.

- **Primary production path**: Cloudflare Workers native R2 binding `MEDIA_BUCKET` (`wrangler.jsonc` -> bucket `senadda-media`).
- **Local / script S3 path**: `@aws-sdk/client-s3` using `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME=senadda-media`, `R2_PUBLIC_URL=https://media.senadda.id`, and `USE_R2_STORAGE=true`.
- **No silent fallback**: Uploading to Supabase Storage (`invitation-images`) is disabled by default (`R2RequiredError` HTTP `503`) unless explicitly opted out via `ALLOW_SUPABASE_STORAGE_FALLBACK=true` or `USE_R2_STORAGE=false`.
- **New invitation guard**: `createAdminInvitation()` (`POST /api/admin/invitations`) and `createInvitation()` reject `*.supabase.co/storage/v1/object/public/...` URLs.
- **Upload limits & formats**:
  - Images: `MAX_IMAGE_UPLOAD_MB` (default `5` MB in dashboard, `ADMIN_MAX_MEDIA_MB` default `15` MB in Admin API); formats JPG, PNG, WebP, GIF, AVIF, SVG.
  - Audio: max `5` MB in dashboard (`ADMIN_MAX_MEDIA_MB` in Admin API); formats MP3, WAV, OGG, AAC, M4A, WebM.
  - Hero, bride, groom, og, closing, event, countdown, rsvp, fgLogo, and slider URLs are stored in `invitation_settings.theme_config.assets`.
  - Gallery image URLs are stored in `gallery_images`.
  - Legacy Supabase Storage paths (if any exist in old revisions) are served through the edge-cached proxy `src/pages/storage/v1/object/public/[...path].ts` and rewritten by `src/utils/cdn.ts`.

Permanent delete removes legacy Supabase Storage files from `invitation-images` only when the same file URL is not referenced by another invitation. This protects duplicated invitations that still share the same uploaded images.

## Add A Template

Follow this structure:

```text
src/templates/
  classic/
    ClassicTemplate.astro
    style.scss
    script.js
    assets/
```

Then set `wedding.template = 'classic'` in the database. The template registry automatically resolves the component from the folder and template name.
The dashboard create/edit forms use the same registry, so the template dropdown updates automatically when a valid template folder is added.

## Add An API Endpoint

Use the existing helper pattern:

- `src/utils/http.ts` for `jsonResponse` and numeric query parsing.
- `src/utils/security.ts` for input validation.
- `src/lib/supabase.ts` for the database connection.

Existing endpoints:

- `src/pages/api/rsvp.ts`
- `src/pages/api/wishes.ts`

## Runtime Invitation

Runtime helpers:

- `src/services/invitation-runtime.ts`: domain/slug resolver, password gate, status maintenance/expired.
- `src/services/view-tracking.ts`: view counter.
- `src/templates/registry.ts`: dynamic template loading.

If you add a new access rule, put it in `invitation-runtime.ts`. If you add analytics behavior, create a dedicated service so `[slug].astro` stays focused.
