-- =========================================================================
-- ROLLBACK: Revert Multi-Session RSVP Tracking, Sent Status & Key Lookup
-- Run manually in Supabase SQL Editor only if reverting 20261202_multi_session_rsvp_and_tracking.sql
-- Backup reference: db/backups/20261202_pre_multi_session_upgrade_backup.json
-- =========================================================================

BEGIN;

DROP INDEX IF EXISTS idx_rsvps_wedding_event_group;
DROP INDEX IF EXISTS idx_sent_invitations_name_key;

ALTER TABLE IF EXISTS sent_invitations
  DROP COLUMN IF EXISTS guest_name_key,
  DROP COLUMN IF EXISTS sent_at;

ALTER TABLE IF EXISTS rsvps
  DROP COLUMN IF EXISTS event_group;

COMMIT;
