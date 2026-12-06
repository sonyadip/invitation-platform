-- =========================================================================
-- MIGRATION: Acquisition Source Attribution, FG Partners & Ad Spends Ledger
-- Mode: Additive & Idempotent (Safe for Live Production DB — Zero Row Edits)
-- Backup reference: db/backups/20261206_pre_acquisition_backup.json
-- Rollback script: db/migrations/20261206_acquisition_tracking_and_ad_spends_rollback.sql
-- Run in Supabase SQL Editor (SQL Editor -> New Query)
-- =========================================================================

BEGIN;

-- 1. Master Photographer / FG Partner Directory
CREATE TABLE IF NOT EXISTS fg_partners (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(255) NOT NULL,
    name_key VARCHAR(255) NOT NULL,
    instagram_url TEXT NULL,
    whatsapp VARCHAR(50) NULL,
    logo_url TEXT NULL,
    logo_color_mode VARCHAR(16) NOT NULL DEFAULT 'original',
    default_label VARCHAR(100) NULL,
    notes TEXT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_fg_partners_name_key
    ON fg_partners(name_key);

-- 2. Ad Spend Ledger (TikTok Ads, Meta Ads IG/FB, Google Ads, etc.)
CREATE TABLE IF NOT EXISTS ad_spends (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    platform VARCHAR(32) NOT NULL,
    spend_date DATE NOT NULL,
    period_end DATE NULL,
    campaign_name VARCHAR(120) NULL,
    landing_target VARCHAR(80) NULL,
    amount BIGINT NOT NULL CHECK (amount >= 0),
    tax_amount BIGINT NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
    leads_count INT NULL CHECK (leads_count IS NULL OR leads_count >= 0),
    notes TEXT NULL,
    created_by VARCHAR(100) NOT NULL DEFAULT 'admin',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ad_spends_spend_date
    ON ad_spends(spend_date DESC);

CREATE INDEX IF NOT EXISTS idx_ad_spends_platform_date
    ON ad_spends(platform, spend_date DESC);

-- 3. Additive Acquisition Columns on weddings (NULL by default; existing live rows remain untouched)
ALTER TABLE IF EXISTS weddings
    ADD COLUMN IF NOT EXISTS acquisition_channel VARCHAR(32) NULL,
    ADD COLUMN IF NOT EXISTS acquisition_platform VARCHAR(32) NULL,
    ADD COLUMN IF NOT EXISTS fg_partner_id UUID NULL REFERENCES fg_partners(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS fg_commission BIGINT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS acquisition_campaign VARCHAR(120) NULL;

CREATE INDEX IF NOT EXISTS idx_weddings_acquisition_channel
    ON weddings(acquisition_channel) WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_weddings_fg_partner_id
    ON weddings(fg_partner_id) WHERE deleted_at IS NULL AND fg_partner_id IS NOT NULL;

-- 4. Updated-at triggers (reuse existing update_updated_at_column function)
DROP TRIGGER IF EXISTS trigger_update_fg_partners_updated_at ON fg_partners;
CREATE TRIGGER trigger_update_fg_partners_updated_at
    BEFORE UPDATE ON fg_partners
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS trigger_update_ad_spends_updated_at ON ad_spends;
CREATE TRIGGER trigger_update_ad_spends_updated_at
    BEFORE UPDATE ON ad_spends
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- 5. Strict Row Level Security & Grants (Admin / service_role only; never exposed to anon)
ALTER TABLE fg_partners ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow service role all on fg_partners" ON fg_partners;
CREATE POLICY "Allow service role all on fg_partners"
    ON fg_partners FOR ALL TO service_role USING (true) WITH CHECK (true);

ALTER TABLE ad_spends ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow service role all on ad_spends" ON ad_spends;
CREATE POLICY "Allow service role all on ad_spends"
    ON ad_spends FOR ALL TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON TABLE fg_partners, ad_spends FROM anon, public;
GRANT ALL ON TABLE fg_partners, ad_spends TO service_role, authenticated;

COMMIT;
