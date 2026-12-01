-- =========================================================================
-- ROLLBACK (STAGE 1 - REVERT sample-wedding TEST STATE ONLY)
-- Backup reference: db/backups/sample_wedding_backup_20261201.json
-- Leaves schema columns intact cleanly without affecting other weddings.
-- =========================================================================

BEGIN;

DO $$
DECLARE
  sample_wid CONSTANT UUID := 'd2d70d7a-b867-4078-8471-9644e7df95a9';
BEGIN
  IF EXISTS (SELECT 1 FROM weddings WHERE id = sample_wid) THEN
    UPDATE weddings
    SET wedding_date = '2026-12-20T08:00:00+00:00'
    WHERE id = sample_wid;

    UPDATE invitation_settings
    SET
      double_event_enabled = false,
      private_guest_only = false,
      theme_config = (theme_config #- '{content,eventALabel}') #- '{content,eventBLabel}'
    WHERE wedding_id = sample_wid;

    UPDATE sent_invitations
    SET event_group = 'event_a'
    WHERE wedding_id = sample_wid;
  END IF;
END $$;

COMMIT;
