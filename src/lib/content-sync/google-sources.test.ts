import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchAllCalendarEvents } from '@/lib/google-calendar';
import { listImageFilesInFolder } from '@/lib/google-drive';
import { fetchVideosFromSheetWithThumbnails } from '@/lib/google-sheets';
import { googleSources } from './google-sources';

vi.mock('@/lib/google-calendar', () => ({ fetchAllCalendarEvents: vi.fn() }));
vi.mock('@/lib/google-drive', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/google-drive')>()),
  listImageFilesInFolder: vi.fn(),
}));
vi.mock('@/lib/google-sheets', () => ({ fetchVideosFromSheetWithThumbnails: vi.fn() }));

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('googleSources', () => {
  it('keys shows by calendar event ID', async () => {
    const details = {
      title: 'Show',
      start: { date: '2026-08-15', time: '7:00 PM' },
      endsAt: null,
      ticketUrl: 'https://example.com',
    };
    vi.mocked(fetchAllCalendarEvents).mockResolvedValue([{ id: 'evt-1', ...details }]);
    expect(await googleSources.shows.list()).toEqual([{ key: 'evt-1', ...details }]);
  });

  it('locates a show from its title only when the calendar has no location', async () => {
    const show = { title: 'Konstruct - Duo', start: { date: '2027-01-28', time: '6:30 PM' }, endsAt: null };
    vi.mocked(fetchAllCalendarEvents).mockResolvedValue([
      { id: 'no-location', ...show },
      { id: 'located', ...show, venue: 'Old Town Square' },
    ]);
    expect(await googleSources.shows.list()).toEqual([
      {
        key: 'no-location',
        ...show,
        venue: 'Konstruct Brewing',
        address: '3027 E Harmony Rd, Suite 2, Fort Collins, CO 80528',
      },
      { key: 'located', ...show, venue: 'Old Town Square' },
    ]);
  });

  it('keys photos by Drive file ID, titled from the filename and in listing order', async () => {
    vi.stubEnv('GOOGLE_DRIVE_PHOTOS_FOLDER_ID', 'folder-1');
    const file = { mimeType: 'image/jpeg', createdTime: '', modifiedTime: '' };
    vi.mocked(listImageFilesInFolder).mockResolvedValue([
      { id: 'a', name: 'sunset-show.jpg', ...file },
      { id: 'b', name: 'backstage.jpg', ...file },
    ]);
    expect(await googleSources.photos.list()).toEqual([
      { key: 'a', filename: 'sunset-show.jpg', mimeType: 'image/jpeg', title: 'Sunset Show', orderIndex: 0 },
      { key: 'b', filename: 'backstage.jpg', mimeType: 'image/jpeg', title: 'Backstage', orderIndex: 1 },
    ]);
    expect(listImageFilesInFolder).toHaveBeenCalledWith('folder-1');
  });

  it('keys videos by YouTube URL', async () => {
    vi.stubEnv('GOOGLE_VIDEOS_SHEET_ID', 'sheet-1');
    const details = {
      title: 'Video',
      category: 'live' as const,
      orderIndex: 3,
      thumbnailUrl: 'https://img.test/1.jpg',
    };
    vi.mocked(fetchVideosFromSheetWithThumbnails).mockResolvedValue([{ youtubeUrl: 'https://youtu.be/1', ...details }]);
    expect(await googleSources.videos.list()).toEqual([{ key: 'https://youtu.be/1', ...details }]);
    expect(fetchVideosFromSheetWithThumbnails).toHaveBeenCalledWith('sheet-1');
  });

  it.each([
    ['photos', 'GOOGLE_DRIVE_PHOTOS_FOLDER_ID'],
    ['videos', 'GOOGLE_VIDEOS_SHEET_ID'],
  ] as const)('rejects listing %s when %s is not set', async (type, name) => {
    vi.stubEnv(name, '');
    await expect(googleSources[type].list()).rejects.toThrow(`${name} not configured`);
  });
});
