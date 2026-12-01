-- =========================================================================
-- MIGRATION: Double Event (Event A / Event B per guest) & Private Guest Link
-- Mode: Additive & Idempotent (Safe for Live Production DB)
-- Backup reference: db/backups/guest_sessions_backup_20261201.json
-- Rollback script: db/migrations/20261201_double_event_and_private_guests_rollback.sql
-- Run in Supabase SQL Editor (SQL Editor -> New Query)
-- =========================================================================

BEGIN;

-- 1. Add opt-in feature flags to invitation_settings (default FALSE -> zero impact on existing invitations)
ALTER TABLE IF EXISTS invitation_settings
  ADD COLUMN IF NOT EXISTS double_event_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS private_guest_only BOOLEAN NOT NULL DEFAULT false;

-- 2. Add target event_group column to sent_invitations ('event_a' | 'event_b', default 'event_a')
ALTER TABLE IF EXISTS sent_invitations
  ADD COLUMN IF NOT EXISTS event_group VARCHAR(16) NOT NULL DEFAULT 'event_a';

-- 3. Configure 'rama-bela' with Sesi Siang (Event A / Default, 11:00 WITA) & Sesi Sore (Event B, 16:00 WITA)
DO $$
DECLARE
  target_wid CONSTANT UUID := '7a25e3f4-cfb3-408d-9256-2bd77339aac2';
BEGIN
  IF EXISTS (SELECT 1 FROM weddings WHERE id = target_wid AND deleted_at IS NULL) THEN
    IF NOT EXISTS (
      SELECT 1 FROM wedding_events WHERE wedding_id = target_wid AND sort_order = 2
    ) THEN
      -- Event A (sort_order = 1): Sesi Siang (11:00 WITA - Selesai)
      UPDATE wedding_events
      SET
        event_date = '2026-12-11T03:00:00+00:00',
        start_time = '11:00 WITA',
        end_time = 'Selesai',
        sort_order = 1
      WHERE wedding_id = target_wid
        AND (id = '8ef994f8-0c6e-4eae-ae2d-6ba678a82384' OR sort_order = 1);

      -- Event B (sort_order = 2): Sesi Sore (16:00 WITA - Selesai)
      INSERT INTO wedding_events (
        wedding_id,
        event_name,
        event_date,
        start_time,
        end_time,
        venue_name,
        venue_address,
        maps_url,
        sort_order
      )
      VALUES (
        target_wid,
        'Resepsi',
        '2026-12-11T08:00:00+00:00',
        '16:00 WITA',
        'Selesai',
        '',
        'Br. Tunon, Singakerta, Ubud, Gianyar',
        'https://maps.app.goo.gl/vRhER3SbHGqrQvK7A?g_st=ic',
        2
      );

      -- Default wedding countdown to Sesi Siang (Event A default)
      UPDATE weddings
      SET wedding_date = '2026-12-11T03:00:00+00:00'
      WHERE id = target_wid;

      -- Enable Double Event with custom labels "Sesi Siang" and "Sesi Sore"
      UPDATE invitation_settings
      SET
        double_event_enabled = true,
        theme_config = jsonb_set(
          jsonb_set(
            COALESCE(theme_config, '{}'::jsonb),
            '{content,eventALabel}',
            '"Sesi Siang"'::jsonb,
            true
          ),
          '{content,eventBLabel}',
          '"Sesi Sore"'::jsonb,
          true
        )
      WHERE wedding_id = target_wid;
    END IF;

    -- Keep any null/empty guests on default Sesi Siang (Event A)
    UPDATE sent_invitations
    SET event_group = 'event_a'
    WHERE wedding_id = target_wid
      AND (event_group IS NULL OR event_group = '');
  END IF;
END $$;

COMMIT;
