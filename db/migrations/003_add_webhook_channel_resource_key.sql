-- Migration: Add webhook_channels.resource_key
-- Records which Watch target a channel serves: the Google calendar ID for
-- calendar channels, the Drive folder ID for Drive channels. Together with
-- resource_type it identifies the target, so duplicate detection and
-- notification verification no longer depend on the Drive-only folder_id.
--
-- Run this BEFORE deploying the code that reads resource_key. Safe to re-run.
--
-- Drive rows copy their folder_id. Calendar rows are left NULL: the calendar ID
-- lives in env, not the database. The first reconcile run after deploy retires
-- those rows and creates a fresh calendar channel, so call
-- POST /api/webhooks/setup right after deploying (until then, calendar push
-- notifications are rejected and calendar changes arrive via the 2-hourly sync).
--
-- folder_id is kept for now so a rollback still works; a later migration drops it.

ALTER TABLE webhook_channels ADD COLUMN IF NOT EXISTS resource_key VARCHAR(255);

UPDATE webhook_channels
SET resource_key = folder_id
WHERE resource_type = 'drive' AND resource_key IS NULL AND folder_id IS NOT NULL;
