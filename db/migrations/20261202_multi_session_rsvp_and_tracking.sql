-- =========================================================================
-- MIGRATION: Multi-Session RSVP Tracking, Guest Sent Status & Key Lookup
-- Mode: Additive & Idempotent (Safe for Live Production DB)
-- Backup reference: db/backups/20261202_pre_multi_session_upgrade_backup.json
-- Rollback script: db/migrations/20261202_multi_session_rsvp_and_tracking_rollback.sql
-- Run in Supabase SQL Editor (SQL Editor -> New Query)
-- =========================================================================

BEGIN;

-- 1. Add session attribution column on RSVPs (NULL for single-event invitations)
ALTER TABLE IF EXISTS rsvps
  ADD COLUMN IF NOT EXISTS event_group VARCHAR(16) NULL;

-- 2. Add send timestamp and normalized lookup key on sent_invitations
ALTER TABLE IF EXISTS sent_invitations
  ADD COLUMN IF NOT EXISTS sent_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS guest_name_key VARCHAR(255) NULL;

-- 3. Backfill normalized guest_name_key on existing guest rows
UPDATE sent_invitations
SET guest_name_key = LOWER(REGEXP_REPLACE(TRIM(guest_name), '\s+', ' ', 'g'))
WHERE guest_name_key IS NULL;

-- 4. Backfill rsvps.event_group for invitations with double_event_enabled = true
UPDATE rsvps r
SET event_group = COALESCE(
  (
    SELECT s.event_group
    FROM sent_invitations s
    WHERE s.wedding_id = r.wedding_id
      AND s.guest_name_key = LOWER(REGEXP_REPLACE(TRIM(r.guest_name), '\s+', ' ', 'g'))
    ORDER BY s.created_at DESC
    LIMIT 1
  ),
  'event_a'
)
FROM invitation_settings st
WHERE st.wedding_id = r.wedding_id
  AND st.double_event_enabled = true
  AND r.event_group IS NULL;

-- 5. Non-blocking lookup indexes (non-unique to preserve legacy rows safely)
CREATE INDEX IF NOT EXISTS idx_sent_invitations_name_key
  ON sent_invitations(wedding_id, guest_name_key);

CREATE INDEX IF NOT EXISTS idx_rsvps_wedding_event_group
  ON rsvps(wedding_id, event_group);

COMMIT;
