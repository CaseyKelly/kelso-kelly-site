import type { WatchTarget } from './types';

/** Production host, used when SITE_URL is not set */
export const DEFAULT_SITE_URL = 'https://kelso-kelly-site.vercel.app';

type Env = Record<string, string | undefined>;

/** The site's public base URL, with no trailing slash */
export function siteUrl(env: Env = process.env): string {
  return (env.SITE_URL || DEFAULT_SITE_URL).replace(/\/+$/, '');
}

/**
 * The Watch targets configured for this deployment. A target is configured
 * when its Google resource ID env var is set.
 */
export function watchTargets(env: Env = process.env): WatchTarget[] {
  const base = siteUrl(env);
  const targets: WatchTarget[] = [];

  if (env.GOOGLE_CALENDAR_ID) {
    targets.push({
      name: 'calendar',
      kind: 'calendar',
      resourceKey: env.GOOGLE_CALENDAR_ID,
      endpoint: `${base}/api/webhook-calendar`,
    });
  }

  if (env.GOOGLE_DRIVE_PHOTOS_FOLDER_ID) {
    targets.push({
      name: 'photos',
      kind: 'drive',
      resourceKey: env.GOOGLE_DRIVE_PHOTOS_FOLDER_ID,
      endpoint: `${base}/api/webhook-drive`,
    });
  }

  if (env.GOOGLE_DRIVE_VIDEOS_FOLDER_ID) {
    targets.push({
      name: 'videos',
      kind: 'drive',
      resourceKey: env.GOOGLE_DRIVE_VIDEOS_FOLDER_ID,
      endpoint: `${base}/api/webhook-drive-videos`,
    });
  }

  return targets;
}
