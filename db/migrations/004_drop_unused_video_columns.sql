-- The site never showed either of these, and stopped writing them in #255
ALTER TABLE videos DROP COLUMN IF EXISTS thumbnail_url, DROP COLUMN IF EXISTS category;
