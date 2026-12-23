-- Whether an uploaded video has its row in the Videos sheet yet. Uploads recorded
-- before this column existed were recorded only after their row was added.
ALTER TABLE youtube_uploads ADD COLUMN IF NOT EXISTS in_sheet BOOLEAN NOT NULL DEFAULT TRUE;
