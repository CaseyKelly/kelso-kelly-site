import { describe, it, expect } from 'vitest';
import { DEFAULT_SITE_URL, driveFolders, siteUrl } from './deployment-config';

describe('siteUrl', () => {
  it('falls back to the default host when SITE_URL is unset', () => {
    expect(siteUrl({})).toBe(DEFAULT_SITE_URL);
  });

  it('drops trailing slashes from SITE_URL', () => {
    expect(siteUrl({ SITE_URL: 'https://example.test//' })).toBe('https://example.test');
  });
});

describe('driveFolders', () => {
  it('says which folder holds the photos and which holds the videos', () => {
    const env = { GOOGLE_DRIVE_PHOTOS_FOLDER_ID: 'photos-folder', GOOGLE_DRIVE_VIDEOS_FOLDER_ID: 'videos-folder' };
    expect(driveFolders(env)).toEqual({ photos: 'photos-folder', videos: 'videos-folder' });
  });

  it('treats an empty folder ID as not configured', () => {
    expect(driveFolders({ GOOGLE_DRIVE_PHOTOS_FOLDER_ID: '' }).photos).toBeUndefined();
  });
});
