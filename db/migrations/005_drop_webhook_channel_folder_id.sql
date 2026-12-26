-- resource_key replaced this in #214, and the site stopped writing it in #262
ALTER TABLE webhook_channels DROP COLUMN IF EXISTS folder_id;
