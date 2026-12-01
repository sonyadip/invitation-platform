-- =========================================================================
-- MIGRATION (STAGE 1 - SAFE TEST ON sample-wedding ONLY)
-- Mode: Additive & Idempotent (Does NOT modify rama-bela or any client wedding)
-- Backup reference: db/backups/sample_wedding_backup_20261201.json
-- Rollback script: db/migrations/20261201_sample_wedding_double_event_staging_rollback.sql
-- Run in Supabase SQL Editor (SQL Editor -> New Query)
-- =========================================================================

BEGIN;

-- 1. Add opt-in feature columns safely (default FALSE / 'event_a' -> zero impact on all client weddings)
ALTER TABLE IF EXISTS invitation_settings
  ADD COLUMN IF NOT EXISTS double_event_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS private_guest_only BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE IF EXISTS sent_invitations
  ADD COLUMN IF NOT EXISTS event_group VARCHAR(16) NOT NULL DEFAULT 'event_a';

-- 2. Enable & configure Double Event strictly for 'sample-wedding' (d2d70d7a-b867-4078-8471-9644e7df95a9)
DO $$
DECLARE
  sample_wid CONSTANT UUID := 'd2d70d7a-b867-4078-8471-9644e7df95a9';
BEGIN
  IF EXISTS (SELECT 1 FROM weddings WHERE id = sample_wid AND deleted_at IS NULL) THEN
    -- Keep existing Event 1 (Upacara Pawiwahan 09:00 WITA) as default wedding_date for Event A
    UPDATE weddings
    SET wedding_date = '2026-12-20T01:00:00+00:00'
    WHERE id = sample_wid;

    -- Activate Double Event on sample-wedding, keep Private Mode false (toggleable via UI checkbox)
    -- and preserve existing theme_config.content.slugAliases ('sample-wedding-siang')
    UPDATE invitation_settings
    SET
      double_event_enabled = true,
      private_guest_only = false,
      theme_config = jsonb_set(
        jsonb_set(
          COALESCE(theme_config, '{}'::jsonb),
          '{content,eventALabel}',
          '"Sesi Siang (Pawiwahan)"'::jsonb,
          true
        ),
        '{content,eventBLabel}',
        '"Sesi Sore (Resepsi)"'::jsonb,
        true
      )
    WHERE wedding_id = sample_wid;

    -- Assign existing test guests cleanly into Event A and Event B for immediate live QA
    UPDATE sent_invitations
    SET event_group = CASE
      WHEN LOWER(TRIM(guest_name)) LIKE '%sore%' THEN 'event_b'
      ELSE 'event_a'
    END
    WHERE wedding_id = sample_wid;
  END IF;
END $$;

COMMIT;
