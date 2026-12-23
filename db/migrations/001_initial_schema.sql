-- The whole schema as it was when migrations started running on deploy.
-- The live database already had it, so this only creates what is missing.
-- One name differs there: the unique constraint on videos.youtube_url is
-- videos_youtube_url_unique, not videos_youtube_url_key.

-- Events table
CREATE TABLE IF NOT EXISTS events (
  id SERIAL PRIMARY KEY,
  google_event_id VARCHAR(255) UNIQUE NOT NULL,
  title VARCHAR(255) NOT NULL,
  date DATE NOT NULL,
  time VARCHAR(50) NOT NULL,
  venue VARCHAR(255),
  address TEXT,
  description TEXT,
  ticket_url TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_events_date ON events(date DESC);
CREATE INDEX IF NOT EXISTS idx_events_google_id ON events(google_event_id);

-- Photos table
CREATE TABLE IF NOT EXISTS photos (
  id SERIAL PRIMARY KEY,
  google_drive_id VARCHAR(255) UNIQUE NOT NULL,
  title VARCHAR(255) NOT NULL,
  category VARCHAR(50) NOT NULL, -- performance, backstage, press, promo
  alt_text TEXT,
  optimized_url TEXT NOT NULL, -- URL to Vercel Blob storage
  width INTEGER,
  height INTEGER,
  order_index INTEGER DEFAULT 0,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_photos_category ON photos(category);
CREATE INDEX IF NOT EXISTS idx_photos_order ON photos(order_index);

-- Videos table
CREATE TABLE IF NOT EXISTS videos (
  id SERIAL PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  youtube_url TEXT UNIQUE NOT NULL,
  thumbnail_url TEXT,
  description TEXT,
  category VARCHAR(50), -- live, music-video, interview
  order_index INTEGER DEFAULT 0,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_videos_order ON videos(order_index);
CREATE INDEX IF NOT EXISTS idx_videos_youtube_url ON videos(youtube_url);

-- Sync log table (for debugging/monitoring)
CREATE TABLE IF NOT EXISTS sync_log (
  id SERIAL PRIMARY KEY,
  sync_type VARCHAR(50) NOT NULL, -- 'calendar', 'photos', 'videos'
  status VARCHAR(50) NOT NULL, -- 'success', 'removals_held', 'error'
  message TEXT,
  synced_at TIMESTAMP DEFAULT NOW(),
  triggered_by VARCHAR(20) -- 'webhook', 'cron', 'manual' (NULL for rows logged before this column existed)
);

ALTER TABLE sync_log ADD COLUMN IF NOT EXISTS triggered_by VARCHAR(20);

CREATE INDEX IF NOT EXISTS idx_sync_log_type ON sync_log(sync_type, synced_at DESC);

-- Webhook channels table (to track active webhooks)
CREATE TABLE IF NOT EXISTS webhook_channels (
  id SERIAL PRIMARY KEY,
  channel_id VARCHAR(255) UNIQUE NOT NULL,
  resource_type VARCHAR(50) NOT NULL, -- 'calendar', 'drive'
  resource_id VARCHAR(255) NOT NULL,
  expiration BIGINT NOT NULL, -- Unix timestamp in milliseconds
  webhook_url TEXT, -- URL where webhook notifications are sent
  folder_id VARCHAR(255), -- Drive folder being watched (resource_type = 'drive' only); lets renewal re-watch the right folder
  last_renewed_at TIMESTAMP, -- When webhook was last successfully renewed
  renewal_failures INTEGER DEFAULT 0, -- Count of consecutive renewal failures
  created_at TIMESTAMP DEFAULT NOW()
);

ALTER TABLE webhook_channels ADD COLUMN IF NOT EXISTS folder_id VARCHAR(255);
-- Which Watch target the channel serves: calendar ID or Drive folder ID
ALTER TABLE webhook_channels ADD COLUMN IF NOT EXISTS resource_key VARCHAR(255);

CREATE INDEX IF NOT EXISTS idx_webhook_channels_expiration ON webhook_channels(expiration);

-- Webhook activity (one row per receiver endpoint). Channels are replaced on
-- every renewal, so activity is keyed by the endpoint, which stays the same,
-- rather than stored on webhook_channels. Answers "is Google still notifying us?"
CREATE TABLE IF NOT EXISTS webhook_activity (
  endpoint VARCHAR(50) PRIMARY KEY, -- 'webhook-calendar', 'webhook-drive', 'webhook-drive-videos'
  last_handshake_at TIMESTAMP, -- Last 'sync' message (Google confirming a new channel reaches us)
  last_notification_at TIMESTAMP, -- Last verified change notification
  notification_count INTEGER NOT NULL DEFAULT 0,
  last_rejected_at TIMESTAMP, -- Last notification refused with 403 (unknown channel)
  rejected_count INTEGER NOT NULL DEFAULT 0
);

-- YouTube uploads table (tracks which Drive video files have already been
-- uploaded to YouTube, so the sync script never uploads the same file twice)
CREATE TABLE IF NOT EXISTS youtube_uploads (
  id SERIAL PRIMARY KEY,
  drive_file_id VARCHAR(255) UNIQUE NOT NULL,
  drive_file_name VARCHAR(255) NOT NULL,
  youtube_video_id VARCHAR(255) NOT NULL,
  youtube_url TEXT NOT NULL,
  uploaded_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_youtube_uploads_drive_file_id ON youtube_uploads(drive_file_id);

-- Contact form rate limit (fixed window per client IP). One row per IP,
-- bumped atomically by incrementContactRateLimit() in src/lib/db.ts so the
-- limit holds across serverless instances.
CREATE TABLE IF NOT EXISTS contact_rate_limits (
  ip VARCHAR(64) PRIMARY KEY,
  window_start TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  request_count INTEGER NOT NULL DEFAULT 1
);
