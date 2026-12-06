import { describe, it, expect } from 'vitest';
import { siteUrl, watchTargets, DEFAULT_SITE_URL } from './targets';

describe('watchTargets', () => {
  it('builds one target per configured Google resource, each with its own endpoint', () => {
    const targets = watchTargets({
      SITE_URL: 'https://example.test/',
      GOOGLE_CALENDAR_ID: 'cal-id',
      GOOGLE_DRIVE_PHOTOS_FOLDER_ID: 'photos-folder',
      GOOGLE_DRIVE_VIDEOS_FOLDER_ID: 'videos-folder',
    });

    expect(targets).toEqual([
      {
        name: 'calendar',
        kind: 'calendar',
        resourceKey: 'cal-id',
        endpoint: 'https://example.test/api/webhook-calendar',
      },
      {
        name: 'photos',
        kind: 'drive',
        resourceKey: 'photos-folder',
        endpoint: 'https://example.test/api/webhook-drive',
      },
      {
        name: 'videos',
        kind: 'drive',
        resourceKey: 'videos-folder',
        endpoint: 'https://example.test/api/webhook-drive-videos',
      },
    ]);
  });

  it('leaves out targets whose resource ID is not configured', () => {
    expect(watchTargets({ GOOGLE_DRIVE_PHOTOS_FOLDER_ID: 'photos-folder' }).map((t) => t.name)).toEqual(['photos']);
  });
});

describe('siteUrl', () => {
  it('falls back to the production host when SITE_URL is unset', () => {
    expect(siteUrl({})).toBe(DEFAULT_SITE_URL);
  });
});
