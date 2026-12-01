-- =========================================================================
-- ROLLBACK: Revert Double Event & Private Guest Link Migration
-- Run manually in Supabase SQL Editor only if reverting 20261201_double_event_and_private_guests.sql
-- Backup reference: db/backups/guest_sessions_backup_20261201.json
-- =========================================================================

BEGIN;

DO $$
DECLARE
  target_wid CONSTANT UUID := '7a25e3f4-cfb3-408d-9256-2bd77339aac2';
BEGIN
  IF EXISTS (SELECT 1 FROM weddings WHERE id = target_wid) THEN
    DELETE FROM wedding_events
    WHERE wedding_id = target_wid
      AND sort_order > 1;

    UPDATE wedding_events
    SET
      event_date = '2026-12-11T08:00:00+00:00',
      start_time = '16:00 WITA',
      end_time = 'Selesai',
      sort_order = 1
    WHERE wedding_id = target_wid
      AND sort_order = 1;

    UPDATE weddings
    SET wedding_date = '2026-12-11T08:00:00+00:00'
    WHERE id = target_wid;

    UPDATE invitation_settings
    SET theme_config = (theme_config #- '{content,eventALabel}') #- '{content,eventBLabel}'
    WHERE wedding_id = target_wid;
  END IF;
END $$;

ALTER TABLE IF EXISTS sent_invitations
  DROP COLUMN IF EXISTS event_group;

ALTER TABLE IF EXISTS invitation_settings
  DROP COLUMN IF EXISTS double_event_enabled,
  DROP COLUMN IF EXISTS private_guest_only;

COMMIT;
