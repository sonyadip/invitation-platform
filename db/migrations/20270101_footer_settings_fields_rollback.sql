-- Rollback footer social channel URLs and description fields on platform_settings
ALTER TABLE platform_settings
  DROP COLUMN IF EXISTS threads_url,
  DROP COLUMN IF EXISTS google_maps_url,
  DROP COLUMN IF EXISTS home_booking_description;
