-- Migration: Add venue_locations table
-- Geocoded show locations for the venue map on /schedule (see
-- src/lib/venue-geocoding.ts). Safe to re-run.

CREATE TABLE IF NOT EXISTS venue_locations (
  query TEXT PRIMARY KEY,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  geocoded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
