-- Add footer social channel URLs and description fields to platform_settings
ALTER TABLE platform_settings
  ADD COLUMN IF NOT EXISTS threads_url TEXT NULL,
  ADD COLUMN IF NOT EXISTS google_maps_url TEXT NULL,
  ADD COLUMN IF NOT EXISTS home_booking_description TEXT NULL;
