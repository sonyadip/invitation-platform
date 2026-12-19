---
name: new-client
description: >-
  Use when creating or onboarding a new client invitation (or updating client media/data)
  from `*FORM DATA UNDANGAN DIGITAL*` or `/new-client`. Handles text/time normalization,
  audio trimming and image WebP conversion to Cloudflare R2, API creation, and ready-to-copy
  WhatsApp handoff output.
---

# New Client Invitation Workflow (`/new-client`)

Follow this end-to-end procedure so new client invitations require minimal follow-ups, obey R2 storage policy, and ship with a ready-to-send WhatsApp confirmation message.

## 1. Parse & Normalize Client Intake Data
1. Extract couple names, parents, addresses, IG handles, event dates/times, venue/maps URL, quote preference, gift accounts/QRIS, music source, photo folder, acquisition channel (`ads`/`fg`/rekomendasi), and `purchasePrice`.
2. Apply Senadda data standards automatically:
   - Normalize names, parent names, and addresses to clean Title Case (`ejaan baku`).
   - Format event time strings as `HH:MM WITA - Selesai` (using colons).
   - Detect religion / ceremony type (Hindu/Pawiwahan/Metatah, Kristen, Islam, Umum) so default scripture quotes and WA guest templates align.
3. **Confirm Missing Essentials Once**: If critical fields are missing or ambiguous (e.g., `mapsUrl` for `published` status, `purchasePrice`, `acquisition` source, or unclear photo picks), ask **one compact confirmation list** before creating.

## 2. Process & Upload Media to Cloudflare R2
Never upload to Supabase Storage and never use `supabase.co/storage` URLs.

- **Audio (YouTube or local file/video)**:
  ```powershell
  npx tsx tools/media-prep.ts audio --src "<yt-url-or-file>" --start <sec> --end <sec> --slug <slug> --upload
  ```
- **Images (Folder or single file, optional portrait crop `--crop 3:4:top`)**:
  ```powershell
  npx tsx tools/media-prep.ts images --src "<folder-or-file>" --slug <slug> --scope <hero|couple|gallery|closing|og|event> --upload
  ```

## 3. Apply Template & Payload Guardrails
- Check slug availability first; prepare a JSON payload for `tools/client-ops.ts`.
- **Slider policy**: Never put `coverImage`/`heroImage` inside `assets.sliderImages` or `assets.bgSliderImages`.
- **Nocturne curation**: Keep `galleryImageUrls` to at most 8 distinct poses/scenes; place remaining non-cover photos in `assets.sliderImages`.
- **Terre default**: Keep dresscode block hidden unless client explicitly provides dresscode details.

## 4. Create / Patch Safely & Output WA Handoff
- Create:
  ```powershell
  npx tsx tools/client-ops.ts create --file scratch/<slug>-payload.json
  ```
- Update existing invitation (fast path for text/image/music revisions; auto-creates `db/backups/` snapshot before mutation):
  ```powershell
  npx tsx tools/client-ops.ts patch <slug> --file scratch/<slug>-patch.json --note "<summary>"
  ```
- If a client revision requires **changing template layout/CSS/shared code** (not just data/media), pause and warn the user first with affected files before editing shared template files.
- Regenerate WhatsApp handoff chat anytime:
  ```powershell
  npx tsx tools/client-ops.ts wa-handoff <slug> --client "<nama panggilan>" --note "<penyesuaian yang perlu dicek klien>"
  ```

## 5. Verify Before Reporting
1. Confirm live or preview page renders with HTTP `200`, zero `supabase.co/storage` URLs, and all R2 assets loading:
   ```powershell
   npx tsx tools/client-ops.ts audit-live --slug <slug> --include-assets
   ```
2. Present the generated **WA Handoff message in plain copy-ready text** plus a brief list of any items adjusted for client review.
