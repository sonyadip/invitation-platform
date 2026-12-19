## Cloudflare R2 Media & New Invitation Policy

When creating or updating invitations (via Admin API, dashboard, or scripts), **never** upload media to Supabase Storage (`invitation-images` bucket) and **never** persist `https://*.supabase.co/storage/v1/object/public/...` URLs.

- **Required storage target**: Cloudflare R2 bucket `senadda-media` with public URL prefix `https://media.senadda.id`.
- **Upload endpoint**: `POST /api/admin/media` (`Authorization: Bearer $ADMIN_API_TOKEN`) or `uploadToR2()` in `src/services/r2-storage.ts`.
- **Mandatory check**: Confirm every uploaded media URL starts with `https://media.senadda.id/` before calling `POST /api/admin/invitations` or `PATCH /api/admin/invitations/<slug>`. If `/api/admin/media` returns `503` (missing R2 runtime config), stop and fix the R2 runtime configuration or upload via local R2 credentials — do not fall back to Supabase Storage.
- Load the `.agents/skills/create-invitation-r2/SKILL.md` skill when handling any request to create or update an invitation.
