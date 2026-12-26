/**
 * Deployment settings read from env vars. The YouTube upload script loads this
 * file straight into Node, so it can't import anything. The address visitors
 * see is `siteConfig.url` in src/data/site-config.ts.
 */

/** Used when SITE_URL is not set */
export const DEFAULT_SITE_URL = 'https://kelso-kelly-site.vercel.app';

export type Env = Record<string, string | undefined>;

/** Where Google, the upload script and alert emails reach this deployment, with no trailing slash */
export function siteUrl(env: Env = process.env): string {
  return (env.SITE_URL || DEFAULT_SITE_URL).replace(/\/+$/, '');
}

export interface DriveFolders {
  /** Photos shown on the site */
  photos?: string;
  /** Raw videos waiting to be uploaded to YouTube */
  videos?: string;
}

/** The Google Drive folder ID for each role. A role is left undefined if it isn't configured. */
export function driveFolders(env: Env = process.env): DriveFolders {
  return {
    photos: env.GOOGLE_DRIVE_PHOTOS_FOLDER_ID || undefined,
    videos: env.GOOGLE_DRIVE_VIDEOS_FOLDER_ID || undefined,
  };
}
