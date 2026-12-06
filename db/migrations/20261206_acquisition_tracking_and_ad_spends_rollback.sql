-- =========================================================================
-- ROLLBACK: Revert Acquisition Tracking, FG Partners & Ad Spends Ledger
-- Run manually in Supabase SQL Editor only if reverting 20261206_acquisition_tracking_and_ad_spends.sql
-- Backup reference: db/backups/20261206_pre_acquisition_backup.json
-- =========================================================================

BEGIN;

DROP INDEX IF EXISTS idx_weddings_fg_partner_id;
DROP INDEX IF EXISTS idx_weddings_acquisition_channel;

ALTER TABLE IF EXISTS weddings
    DROP COLUMN IF EXISTS acquisition_campaign,
    DROP COLUMN IF EXISTS fg_commission,
    DROP COLUMN IF EXISTS fg_partner_id,
    DROP COLUMN IF EXISTS acquisition_platform,
    DROP COLUMN IF EXISTS acquisition_channel;

DROP TRIGGER IF EXISTS trigger_update_ad_spends_updated_at ON ad_spends;
DROP TRIGGER IF EXISTS trigger_update_fg_partners_updated_at ON fg_partners;

DROP TABLE IF EXISTS ad_spends;
DROP TABLE IF EXISTS fg_partners;

COMMIT;
