import { driveFolders, siteUrl, type Env } from '@/lib/deployment-config';
import type { WatchTarget } from './types';

/**
 * The Watch targets configured for this deployment. A target is configured
 * when its Google resource ID env var is set.
 */
export function watchTargets(env: Env = process.env): WatchTarget[] {
  const base = siteUrl(env);
  const folders = driveFolders(env);
  const targets: WatchTarget[] = [];

  if (env.GOOGLE_CALENDAR_ID) {
    targets.push({
      name: 'calendar',
      kind: 'calendar',
      resourceKey: env.GOOGLE_CALENDAR_ID,
      endpoint: `${base}/api/webhook-calendar`,
    });
  }

  if (folders.photos) {
    targets.push({
      name: 'photos',
      kind: 'drive',
      resourceKey: folders.photos,
      endpoint: `${base}/api/webhook-drive`,
    });
  }

  if (folders.videos) {
    targets.push({
      name: 'videos',
      kind: 'drive',
      resourceKey: folders.videos,
      endpoint: `${base}/api/webhook-drive-videos`,
    });
  }

  return targets;
}
