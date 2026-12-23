-- When a show ends, from Google Calendar. NULL if the calendar gives no end time, and for all-day shows.
ALTER TABLE events ADD COLUMN IF NOT EXISTS ends_at TIMESTAMPTZ;
