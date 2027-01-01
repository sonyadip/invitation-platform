-- Aura Invite - Supabase Database Schema Migration Script
-- Execute this script directly in your Supabase SQL Editor (SQL Editor -> New Query)

-- 1. Enable UUID Extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 2. Drop existing tables if cleaning up (Optional)
-- DROP TABLE IF EXISTS custom_domains;
-- DROP TABLE IF EXISTS invitation_views;
-- DROP TABLE IF EXISTS rsvps;
-- DROP TABLE IF EXISTS gift_accounts;
-- DROP TABLE IF EXISTS gallery_images;
-- DROP TABLE IF EXISTS wedding_events;
-- DROP TABLE IF EXISTS invitation_settings;
-- DROP TABLE IF EXISTS weddings;
-- DROP TYPE IF EXISTS wedding_status;

-- 3. Create Custom Status ENUM
CREATE TYPE wedding_status AS ENUM ('draft', 'published', 'archived');

-- 4. Create WEDDINGS Table (Core Data)
CREATE TABLE weddings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    slug VARCHAR(255) UNIQUE NOT NULL,
    bride_name VARCHAR(255) NOT NULL,
    groom_name VARCHAR(255) NOT NULL,
    bride_full_name VARCHAR(255) NOT NULL,
    groom_full_name VARCHAR(255) NOT NULL,
    wedding_date TIMESTAMPTZ NOT NULL,
    venue_name VARCHAR(255) NOT NULL,
    venue_address TEXT NOT NULL,
    maps_url TEXT NOT NULL,
    story JSONB NOT NULL DEFAULT '[]'::jsonb, -- Timeline array: [{"year": "2020", "title": "First Meet", "description": "..."}]
    music_url TEXT NULL,
    template VARCHAR(50) NOT NULL DEFAULT 'noir', -- folder key in src/templates, e.g. noir or allure
    status wedding_status NOT NULL DEFAULT 'draft',
    purchase_price BIGINT NULL,
    acquisition_channel VARCHAR(32) NULL,
    acquisition_platform VARCHAR(32) NULL,
    fg_partner_id UUID NULL,
    fg_commission BIGINT NULL DEFAULT 0,
    acquisition_campaign VARCHAR(120) NULL,
    client_password_hash VARCHAR(255) NULL,
    deleted_at TIMESTAMPTZ NULL,
    deleted_by VARCHAR(255) NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Create INVITATION SETTINGS Table
CREATE TABLE invitation_settings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    wedding_id UUID NOT NULL REFERENCES weddings(id) ON DELETE CASCADE UNIQUE,
    rsvp_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    music_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    music_autoplay BOOLEAN NOT NULL DEFAULT FALSE,
    countdown_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    gallery_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    wishes_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    gift_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    share_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    view_counter_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    maintenance_mode BOOLEAN NOT NULL DEFAULT FALSE,
    expiration_date TIMESTAMPTZ NULL,
    password_protection_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    access_password VARCHAR(255) NULL, -- Password access code
    double_event_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    private_guest_only BOOLEAN NOT NULL DEFAULT FALSE,
    sections JSONB NOT NULL DEFAULT '{
        "hero": true,
        "countdown": true,
        "coupleInfo": true,
        "eventDetails": true,
        "story": true,
        "gallery": true,
        "rsvp": true,
        "wishes": true,
        "gift": true,
        "music": true,
        "share": true
    }'::jsonb,
    theme_config JSONB NOT NULL DEFAULT '{
        "theme": {
            "primaryColor": "#C8A165",
            "secondaryColor": "#F5F1EA",
            "textColor": "#2D3748",
            "bgColor": "#FFFFFF",
            "fontHeading": "Playfair Display",
            "fontBody": "Inter"
        },
        "layout": {
            "heroStyle": "centered",
            "galleryColumns": 3
        }
    }'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Create WEDDING EVENTS Table (supports dynamic sub-events such as ceremony, reception, and tea ceremony)
CREATE TABLE wedding_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    wedding_id UUID NOT NULL REFERENCES weddings(id) ON DELETE CASCADE,
    event_name VARCHAR(255) NOT NULL, -- Ceremony, Reception, Engagement, Tea Ceremony
    event_date TIMESTAMPTZ NOT NULL,
    start_time VARCHAR(50) NOT NULL, -- e.g., '09:00'
    end_time VARCHAR(50) NOT NULL,   -- e.g., '12:00' or 'Finished'
    venue_name VARCHAR(255) NOT NULL,
    venue_address TEXT NOT NULL,
    maps_url TEXT NOT NULL,
    sort_order INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Create GALLERY IMAGES Table
CREATE TABLE gallery_images (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    wedding_id UUID NOT NULL REFERENCES weddings(id) ON DELETE CASCADE,
    image_url TEXT NOT NULL,
    sort_order INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Create GIFT ACCOUNTS Table (Bank accounts & QRIS images)
CREATE TABLE gift_accounts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    wedding_id UUID NOT NULL REFERENCES weddings(id) ON DELETE CASCADE,
    bank_name VARCHAR(100) NOT NULL, -- e.g., 'BCA', 'Mandiri', 'GOPAY', 'QRIS'
    account_number VARCHAR(100) NOT NULL,
    account_name VARCHAR(255) NOT NULL,
    qris_url TEXT NULL, -- Image URL for QRIS code scan
    sort_order INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Create RSVPS Table (Guest confirmations & wishes)
CREATE TABLE rsvps (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    wedding_id UUID NOT NULL REFERENCES weddings(id) ON DELETE CASCADE,
    guest_name VARCHAR(255) NOT NULL,
    attendance_status VARCHAR(50) NOT NULL, -- 'attending', 'declined'
    guest_count INT NOT NULL DEFAULT 1,
    event_group VARCHAR(16) NULL,
    message TEXT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Create INVITATION VIEWS Table (Privacy-friendly daily view tracks)
CREATE TABLE invitation_views (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    wedding_id UUID NOT NULL REFERENCES weddings(id) ON DELETE CASCADE,
    ip_hash VARCHAR(64) NOT NULL, -- SHA-256 hash of client IP
    user_agent TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. Create CUSTOM DOMAINS Table (Domain bindings)
CREATE TABLE custom_domains (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    wedding_id UUID NOT NULL REFERENCES weddings(id) ON DELETE CASCADE UNIQUE,
    domain VARCHAR(255) NOT NULL UNIQUE,
    status VARCHAR(50) NOT NULL DEFAULT 'active', -- pending, active, failed
    ssl_status VARCHAR(50) NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. Create Optimization Indexes
CREATE INDEX idx_weddings_slug ON weddings(slug) WHERE deleted_at IS NULL;
CREATE INDEX idx_custom_domains_domain ON custom_domains(domain);
CREATE INDEX idx_gallery_images_wedding ON gallery_images(wedding_id, sort_order);
CREATE INDEX idx_wedding_events_wedding ON wedding_events(wedding_id, sort_order);
CREATE INDEX idx_gift_accounts_wedding ON gift_accounts(wedding_id, sort_order);
CREATE INDEX idx_rsvps_wedding ON rsvps(wedding_id);
CREATE INDEX idx_rsvps_wedding_event_group ON rsvps(wedding_id, event_group);
CREATE INDEX idx_invitation_views_hash ON invitation_views(wedding_id, ip_hash);

-- 13. Create Automatically Updated At Triggers
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER trigger_update_weddings_updated_at
    BEFORE UPDATE ON weddings
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER trigger_update_settings_updated_at
    BEFORE UPDATE ON invitation_settings
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- 14. Configure Row Level Security (RLS) Policies
-- By default, Supabase enables RLS on new tables. We must define public policies for invitations to load.

-- weddings
ALTER TABLE weddings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public read weddings" ON weddings;
CREATE POLICY "Allow public read weddings" ON weddings FOR SELECT TO public USING (true);

-- invitation_settings
ALTER TABLE invitation_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public read settings" ON invitation_settings;
CREATE POLICY "Allow public read settings" ON invitation_settings FOR SELECT TO public USING (true);

-- wedding_events
ALTER TABLE wedding_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public read events" ON wedding_events;
CREATE POLICY "Allow public read events" ON wedding_events FOR SELECT TO public USING (true);

-- gallery_images
ALTER TABLE gallery_images ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public read gallery" ON gallery_images;
CREATE POLICY "Allow public read gallery" ON gallery_images FOR SELECT TO public USING (true);

-- gift_accounts
ALTER TABLE gift_accounts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public read gifts" ON gift_accounts;
CREATE POLICY "Allow public read gifts" ON gift_accounts FOR SELECT TO public USING (true);

-- rsvps
ALTER TABLE rsvps ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public read rsvps" ON rsvps;
CREATE POLICY "Allow public read rsvps" ON rsvps FOR SELECT TO public USING (true);
DROP POLICY IF EXISTS "Allow public insert rsvps" ON rsvps;
CREATE POLICY "Allow public insert rsvps" ON rsvps FOR INSERT TO public WITH CHECK (true);

-- invitation_views
ALTER TABLE invitation_views ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public read views" ON invitation_views;
CREATE POLICY "Allow public read views" ON invitation_views FOR SELECT TO public USING (true);
DROP POLICY IF EXISTS "Allow public insert views" ON invitation_views;
CREATE POLICY "Allow public insert views" ON invitation_views FOR INSERT TO public WITH CHECK (true);

-- custom_domains
ALTER TABLE custom_domains ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public read domains" ON custom_domains;
CREATE POLICY "Allow public read domains" ON custom_domains FOR SELECT TO public USING (true);

-- 15. Create PLATFORM SETTINGS Table (Global platform configuration)
-- Run this migration separately if the table doesn't exist yet:
CREATE TABLE IF NOT EXISTS platform_settings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    site_name VARCHAR(255) NOT NULL DEFAULT 'Senadda',
    site_tagline TEXT NULL,
    logo_url TEXT NULL,
    logo_dark_url TEXT NULL,
    whatsapp_url TEXT NULL,
    instagram_url TEXT NULL,
    email VARCHAR(255) NULL,
    facebook_url TEXT NULL,
    tiktok_url TEXT NULL,
    youtube_url TEXT NULL,
    threads_url TEXT NULL,
    google_maps_url TEXT NULL,
    home_heading_1 VARCHAR(255) NULL,
    home_heading_2 VARCHAR(255) NULL,
    home_heading_3 VARCHAR(255) NULL,
    home_description TEXT NULL,
    home_cta_label VARCHAR(255) NULL,
    home_templates_eyebrow VARCHAR(255) NULL,
    home_templates_heading VARCHAR(255) NULL,
    home_booking_eyebrow VARCHAR(255) NULL,
    home_booking_heading VARCHAR(255) NULL,
    home_booking_description TEXT NULL,
    home_booking_cta VARCHAR(255) NULL,
    home_hero_seal_text VARCHAR(255) NULL,
    home_stat_number VARCHAR(255) NULL,
    home_stat_label VARCHAR(255) NULL,
    home_template_cards JSONB NULL,
    meta_title VARCHAR(255) NULL,
    meta_description TEXT NULL,
    google_analytics_id VARCHAR(255) NULL,
    google_tag_manager_id VARCHAR(255) NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- RLS: public can read, only service_role can write
ALTER TABLE platform_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public read platform_settings" ON platform_settings;
CREATE POLICY "Allow public read platform_settings" ON platform_settings FOR SELECT TO public USING (true);

-- Trigger for updated_at
CREATE TRIGGER trigger_update_platform_settings_updated_at
    BEFORE UPDATE ON platform_settings
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- 16. Create ACTIVITY LOGS Table (Centralized audit trail)
CREATE TABLE IF NOT EXISTS activity_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    wedding_id UUID REFERENCES weddings(id) ON DELETE CASCADE,
    slug VARCHAR(255) NULL,
    actor_type VARCHAR(50) NOT NULL DEFAULT 'admin', -- 'admin', 'client', 'guest', 'system'
    actor_name VARCHAR(255) NULL,
    action VARCHAR(100) NOT NULL,
    entity_type VARCHAR(50) NOT NULL DEFAULT 'invitation',
    entity_id VARCHAR(255) NULL,
    description TEXT NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_activity_logs_wedding_id ON activity_logs(wedding_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_logs_slug ON activity_logs(slug, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_logs_action ON activity_logs(action);
CREATE INDEX IF NOT EXISTS idx_activity_logs_created_at ON activity_logs(created_at DESC);

ALTER TABLE activity_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow service role all on activity_logs" ON activity_logs;
CREATE POLICY "Allow service role all on activity_logs" ON activity_logs FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 17. Create INVITATION REVISIONS Table (Snapshot history & rollback)
CREATE TABLE IF NOT EXISTS invitation_revisions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    wedding_id UUID NOT NULL REFERENCES weddings(id) ON DELETE CASCADE,
    revision_number INT NOT NULL,
    title VARCHAR(255) NOT NULL,
    note TEXT NULL,
    created_by VARCHAR(100) NOT NULL DEFAULT 'admin',
    snapshot JSONB NOT NULL,
    changes_summary JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_invitation_revisions_wedding ON invitation_revisions(wedding_id, revision_number DESC);

ALTER TABLE invitation_revisions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow service role all on invitation_revisions" ON invitation_revisions;
CREATE POLICY "Allow service role all on invitation_revisions" ON invitation_revisions FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 18. Create SENT INVITATIONS Table (Guest recipient tracking)
CREATE TABLE IF NOT EXISTS sent_invitations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    wedding_id UUID NOT NULL REFERENCES weddings(id) ON DELETE CASCADE,
    guest_name VARCHAR(255) NOT NULL,
    guest_name_key VARCHAR(255) NULL,
    phone VARCHAR(50) NULL,
    event_group VARCHAR(16) NOT NULL DEFAULT 'event_a',
    sent_at TIMESTAMPTZ NULL,
    opened_at TIMESTAMPTZ NULL,
    last_opened_at TIMESTAMPTZ NULL,
    open_count INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sent_invitations_wedding_id ON sent_invitations(wedding_id);
CREATE INDEX IF NOT EXISTS idx_sent_invitations_lookup ON sent_invitations(wedding_id, LOWER(guest_name));
CREATE INDEX IF NOT EXISTS idx_sent_invitations_name_key ON sent_invitations(wedding_id, guest_name_key);

ALTER TABLE sent_invitations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow service role all on sent_invitations" ON sent_invitations;
CREATE POLICY "Allow service role all on sent_invitations" ON sent_invitations FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 19. Create INVITATION EVENTS Table (Interaction tracking)
CREATE TABLE IF NOT EXISTS invitation_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    wedding_id UUID NOT NULL REFERENCES weddings(id) ON DELETE CASCADE,
    event_type VARCHAR(50) NOT NULL,
    guest_name VARCHAR(255) NULL,
    metadata JSONB NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_invitation_events_wedding_type ON invitation_events(wedding_id, event_type);
CREATE INDEX IF NOT EXISTS idx_invitation_events_created ON invitation_events(wedding_id, created_at DESC);

ALTER TABLE invitation_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public insert invitation_events" ON invitation_events;
CREATE POLICY "Allow public insert invitation_events" ON invitation_events FOR INSERT TO public WITH CHECK (true);
DROP POLICY IF EXISTS "Allow service role all on invitation_events" ON invitation_events;
CREATE POLICY "Allow service role all on invitation_events" ON invitation_events FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 19b. Create FG PARTNERS & AD SPENDS Tables (Admin-only financial & partner tracking)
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

CREATE UNIQUE INDEX IF NOT EXISTS idx_fg_partners_name_key ON fg_partners(name_key);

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

CREATE INDEX IF NOT EXISTS idx_ad_spends_spend_date ON ad_spends(spend_date DESC);
CREATE INDEX IF NOT EXISTS idx_ad_spends_platform_date ON ad_spends(platform, spend_date DESC);

ALTER TABLE fg_partners ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow service role all on fg_partners" ON fg_partners;
CREATE POLICY "Allow service role all on fg_partners" ON fg_partners FOR ALL TO service_role USING (true) WITH CHECK (true);

ALTER TABLE ad_spends ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow service role all on ad_spends" ON ad_spends;
CREATE POLICY "Allow service role all on ad_spends" ON ad_spends FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE TRIGGER trigger_update_fg_partners_updated_at
    BEFORE UPDATE ON fg_partners
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER trigger_update_ad_spends_updated_at
    BEFORE UPDATE ON ad_spends
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- =========================================================================
-- 20. EXPLICIT POSTGRESQL DATA API GRANTS (Supabase PostgREST & supabase-js)
-- Required starting October 30 for any new tables and fresh deployments
-- =========================================================================

-- Ensure schema usage
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- Grant service_role full privileges (admin backend & SSR)
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO service_role;

-- Grant authenticated role permissions
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO authenticated;

-- Grant anon role read privileges for public invitation display
GRANT SELECT ON TABLE 
    weddings,
    invitation_settings,
    wedding_events,
    gallery_images,
    gift_accounts,
    rsvps,
    custom_domains,
    platform_settings
TO anon;

-- Grant anon role write privileges for guest RSVP & tracking
GRANT INSERT ON TABLE 
    rsvps,
    invitation_views,
    invitation_events
TO anon;

-- Auto-grant future tables to service_role and authenticated
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON ROUTINES TO service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON ROUTINES TO authenticated;
