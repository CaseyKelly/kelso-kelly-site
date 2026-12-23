import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { revalidatePath } from 'next/cache';
import { sql } from '@/lib/db';
import { sendWebhookAlert } from '@/lib/notifications';
import { reportError } from '@/lib/report-error';
import { FakePhotoAssets, FakeSource } from './fakes';
import { createContentSync, type ContentSync, type PhotoItem, type ShowItem, type VideoItem } from './index';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/notifications', () => ({ sendWebhookAlert: vi.fn(async () => true) }));
vi.mock('@/lib/report-error', () => ({ reportError: vi.fn() }));

let shows: FakeSource<ShowItem>;
let photos: FakeSource<PhotoItem>;
let videos: FakeSource<VideoItem>;
let photoAssets: FakePhotoAssets;
let contentSync: ContentSync;

const show = (n: number, overrides: Partial<ShowItem> = {}): ShowItem => ({
  key: `show-${n}`,
  title: `Show ${n}`,
  start: { date: '2026-08-15', time: '7:00 PM' },
  endsAt: null,
  ...overrides,
});
const photo = (n: number, overrides: Partial<PhotoItem> = {}): PhotoItem => ({
  key: `photo-${n}`,
  filename: `photo-${n}.jpg`,
  mimeType: 'image/jpeg',
  title: `Photo ${n}`,
  orderIndex: n,
  ...overrides,
});
const video = (n: number, overrides: Partial<VideoItem> = {}): VideoItem => ({
  key: `https://youtu.be/video-${n}`,
  title: `Video ${n}`,
  orderIndex: n,
  ...overrides,
});
const many = <T>(count: number, make: (n: number) => T): T[] => Array.from({ length: count }, (_, n) => make(n));

/** A date Postgres rejects, so writing this show fails */
const badShow = (n: number): ShowItem => show(n, { start: { date: 'not a date', time: '7:00 PM' } });

async function count(table: 'events' | 'photos' | 'videos'): Promise<number> {
  const rows = await sql.query(`SELECT COUNT(*)::int AS count FROM ${table}`);
  return rows[0].count;
}

async function logs(): Promise<Record<string, unknown>[]> {
  return sql`SELECT sync_type, status, message, triggered_by FROM sync_log ORDER BY id`;
}

beforeEach(async () => {
  vi.clearAllMocks();
  await sql`TRUNCATE events, photos, videos, sync_log RESTART IDENTITY`;
  shows = new FakeSource();
  photos = new FakeSource();
  videos = new FakeSource();
  photoAssets = new FakePhotoAssets();
  contentSync = createContentSync({ sources: { shows, photos, videos }, photoAssets });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('a run', () => {
  it.each([
    { type: 'shows', logType: 'calendar', pages: ['/schedule', '/'] },
    { type: 'photos', logType: 'photos', pages: ['/media'] },
    { type: 'videos', logType: 'videos', pages: ['/media', '/'] },
  ] as const)('creates, updates, leaves and removes $type to match the Source', async ({ type, logType, pages }) => {
    shows.items = many(4, show);
    photos.items = many(4, photo);
    videos.items = many(4, video);
    await contentSync.run(type, { trigger: 'manual' });
    vi.clearAllMocks();

    // 0 is unchanged, 1 is renamed, 2 and 3 are gone, 4 is new
    const renamed = { title: 'Renamed' };
    shows.items = [show(0), show(1, renamed), show(4)];
    photos.items = [photo(0), photo(1, renamed), photo(4)];
    videos.items = [video(0), video(1, renamed), video(4)];
    const result = await contentSync.run(type, { trigger: 'webhook' });

    expect(result).toMatchObject({
      success: true,
      outcome: 'synced',
      details: { listed: 3, created: 1, updated: 1, unchanged: 1, removed: 2, held: 0, failed: 0 },
    });
    expect((await logs()).at(-1)).toEqual({
      sync_type: logType,
      status: 'success',
      message: 'Created: 1, Updated: 1, Unchanged: 1, Removed: 2',
      triggered_by: 'webhook',
    });
    expect(vi.mocked(revalidatePath).mock.calls).toEqual(pages.map((page) => [page]));
    expect(reportError).not.toHaveBeenCalled();
  });

  it('changes nothing and fails when the Source cannot be listed', async () => {
    shows.items = many(3, show);
    await contentSync.run('shows', { trigger: 'manual' });
    vi.clearAllMocks();

    shows.error = new Error('Calendar API down');
    const result = await contentSync.run('shows', { trigger: 'cron' });
    expect(result.outcome).toBe('throttled');

    const failed = await contentSync.run('shows', { trigger: 'webhook' });
    expect(failed).toMatchObject({ success: false, outcome: 'failed' });
    expect(failed.message).toContain('Calendar API down');
    expect(await count('events')).toBe(3);
    expect(revalidatePath).not.toHaveBeenCalled();
    expect((await logs()).at(-1)).toMatchObject({ status: 'error', triggered_by: 'webhook' });
    expect(reportError).toHaveBeenCalledExactlyOnceWith(
      shows.error,
      expect.objectContaining({ area: 'sync-calendar' })
    );
  });

  it('carries on past an item that fails, still removes what is gone, and fails at the end', async () => {
    shows.items = [show(1), show(2)];
    await contentSync.run('shows', { trigger: 'manual' });

    shows.items = [badShow(3), show(1), show(4)];
    const result = await contentSync.run('shows', { trigger: 'manual' });

    expect(result).toMatchObject({
      success: false,
      outcome: 'failed',
      details: { created: 1, unchanged: 1, removed: 1, failed: 1 },
    });
    expect((await logs()).at(-1)).toMatchObject({ status: 'error' });
    expect(revalidatePath).toHaveBeenCalledWith('/schedule');
    expect(reportError).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
      area: 'sync-calendar',
      tags: { trigger: 'manual', step: 'write' },
      extra: { key: 'show-3' },
    });
  });
});

describe('throttle', () => {
  it('skips a cron run after a completed run of the same type, but not a push or manual run', async () => {
    await contentSync.run('shows', { trigger: 'webhook' });

    const cron = await contentSync.run('shows', { trigger: 'cron' });
    expect(cron).toMatchObject({ success: true, outcome: 'throttled' });
    expect(shows.listCalls).toBe(1);
    expect(await logs()).toHaveLength(1);

    await contentSync.run('shows', { trigger: 'webhook' });
    await contentSync.run('shows', { trigger: 'manual' });
    expect(shows.listCalls).toBe(3);

    expect((await contentSync.run('videos', { trigger: 'cron' })).outcome).toBe('synced');
  });

  it('lets a cron run through once 5 minutes have passed', async () => {
    await contentSync.run('shows', { trigger: 'cron' });
    await sql`UPDATE sync_log SET synced_at = NOW() - INTERVAL '5 minutes 1 second'`;
    expect((await contentSync.run('shows', { trigger: 'cron' })).outcome).toBe('synced');
  });

  it('lets a cron run retry straight after a failed run', async () => {
    shows.error = new Error('Calendar API down');
    await contentSync.run('shows', { trigger: 'cron' });
    shows.error = null;
    expect((await contentSync.run('shows', { trigger: 'cron' })).outcome).toBe('synced');
  });

  it('counts a run that held removals as completed', async () => {
    shows.items = many(10, show);
    await contentSync.run('shows', { trigger: 'manual' });
    shows.items = many(5, show);
    await contentSync.run('shows', { trigger: 'webhook' });
    await sql`DELETE FROM sync_log WHERE status = 'success'`;
    expect((await contentSync.run('shows', { trigger: 'cron' })).outcome).toBe('throttled');
  });
});

describe('Removal guard', () => {
  async function syncShows(stored: number, listed: number) {
    shows.items = many(stored, show);
    await contentSync.run('shows', { trigger: 'manual' });
    vi.clearAllMocks();
    shows.items = many(listed, show);
    return contentSync.run('shows', { trigger: 'webhook' });
  }

  it.each([
    { stored: 10, listed: 6, why: 'fewer than 5 items' },
    { stored: 25, listed: 20, why: 'exactly 20%' },
  ])('allows removing $why ($stored stored, $listed listed)', async ({ stored, listed }) => {
    const result = await syncShows(stored, listed);
    expect(result.details).toMatchObject({ removed: stored - listed, held: 0 });
    expect(await count('events')).toBe(listed);
  });

  it.each([
    { stored: 20, listed: 15, why: '5 or more items and over 20%' },
    { stored: 1, listed: 0, why: 'everything, because the listing is empty' },
  ])('holds removing $why ($stored stored, $listed listed)', async ({ stored, listed }) => {
    const result = await syncShows(stored, listed);
    expect(result).toMatchObject({
      success: true,
      outcome: 'removals_held',
      details: { removed: 0, held: stored - listed },
    });
    expect(await count('events')).toBe(stored);
    expect((await logs()).at(-1)).toMatchObject({ status: 'removals_held' });
  });

  it('treats an empty listing as fine when nothing is stored', async () => {
    expect((await contentSync.run('shows', { trigger: 'manual' })).outcome).toBe('synced');
  });

  it.each(['photos', 'videos'] as const)('protects %s too', async (type) => {
    photos.items = many(6, photo);
    videos.items = many(6, video);
    await contentSync.run(type, { trigger: 'manual' });
    photos.items = [photo(0)];
    videos.items = [video(0)];
    expect((await contentSync.run(type, { trigger: 'webhook' })).details).toMatchObject({ removed: 0, held: 5 });
    expect(await count(type)).toBe(6);
    expect(photoAssets.hosted.size).toBe(type === 'photos' ? 6 : 0);
  });

  it('still writes new and changed items while holding', async () => {
    shows.items = many(6, show);
    await contentSync.run('shows', { trigger: 'manual' });
    shows.items = [show(0, { title: 'Renamed' }), show(99)];
    expect((await contentSync.run('shows', { trigger: 'webhook' })).details).toMatchObject({
      created: 1,
      updated: 1,
      held: 5,
    });
  });

  it.each([0, 2])('applies held removals when a manual run releases them (%i still listed)', async (listed) => {
    await syncShows(10, listed);
    const result = await contentSync.run('shows', { trigger: 'manual', releaseHeldRemovals: true });
    expect(result).toMatchObject({ outcome: 'synced', details: { removed: 10 - listed, held: 0 } });
    expect(await count('events')).toBe(listed);
  });

  it('keeps holding on a manual run that does not release', async () => {
    await syncShows(10, 2);
    expect((await contentSync.run('shows', { trigger: 'manual' })).outcome).toBe('removals_held');
  });

  it('emails once per hold and reports every held run to Sentry', async () => {
    await syncShows(10, 2);
    expect(sendWebhookAlert).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        type: 'removals_held',
        message: expect.stringContaining('/api/sync-calendar?release-held-removals=true'),
      })
    );

    await contentSync.run('shows', { trigger: 'webhook' });
    expect(sendWebhookAlert).toHaveBeenCalledTimes(1);
    expect(reportError).toHaveBeenCalledTimes(2);

    // The Source recovers, then goes wrong again: a new hold
    shows.items = many(10, show);
    await contentSync.run('shows', { trigger: 'webhook' });
    shows.items = many(2, show);
    await contentSync.run('shows', { trigger: 'webhook' });
    expect(sendWebhookAlert).toHaveBeenCalledTimes(2);
  });

  it('fails a run that has both a failed item and a hold, and emails once about each', async () => {
    await syncShows(10, 2);
    vi.clearAllMocks();
    await sql`DELETE FROM sync_log`;
    shows.items = [show(0), show(1), badShow(99)];

    const result = await contentSync.run('shows', { trigger: 'webhook' });
    await contentSync.run('shows', { trigger: 'webhook' });

    expect(result).toMatchObject({ success: false, outcome: 'failed', details: { failed: 1, held: 8 } });
    expect((await logs()).map((l) => l.status)).toEqual(['error', 'error']);
    expect(vi.mocked(sendWebhookAlert).mock.calls.map(([alert]) => alert.type)).toEqual([
      'sync_failed',
      'removals_held',
    ]);
  });
});

describe('failure emails', () => {
  const emails = () => vi.mocked(sendWebhookAlert).mock.calls.map(([alert]) => alert);

  it.each([
    { type: 'shows', trigger: 'cron' },
    { type: 'photos', trigger: 'webhook' },
    { type: 'videos', trigger: 'manual' },
  ] as const)('emails when a $trigger run of $type fails', async ({ type, trigger }) => {
    ({ shows, photos, videos })[type].error = new Error('Google is down');
    await contentSync.run(type, { trigger });

    expect(emails()).toEqual([
      {
        type: 'sync_failed',
        message: expect.stringContaining(`The sync of ${type} failed`),
        details: { failures: ['Error: Google is down'], counts: expect.any(Object) },
      },
    ]);
  });

  it('names an item that fails and says why', async () => {
    shows.items = [show(1), badShow(2)];
    await contentSync.run('shows', { trigger: 'cron' });

    expect(emails()).toMatchObject([
      {
        type: 'sync_failed',
        message: expect.stringContaining('Not all shows could be synced.'),
        details: { failures: [expect.stringMatching(/^Show 2: .*not a date/)] },
      },
    ]);
  });

  it('skips a show with no start, keeps what the site already had for it, and names it', async () => {
    shows.items = [show(1)];
    await contentSync.run('shows', { trigger: 'manual' });

    shows.items = [show(1, { title: 'Renamed', start: null }), show(2, { start: null }), show(3)];
    await contentSync.run('shows', { trigger: 'webhook' });

    const rows = await sql`SELECT title FROM events ORDER BY title`;
    expect(rows.map((row) => row.title)).toEqual(['Show 1', 'Show 3']);
    expect(emails()).toMatchObject([
      {
        details: {
          failures: [
            'Renamed: Error: Google Calendar gives no usable start date for it',
            'Show 2: Error: Google Calendar gives no usable start date for it',
          ],
        },
      },
    ]);
  });

  it('takes a video down when its link breaks, syncs the rest and says which row to fix', async () => {
    videos.items = [video(1), video(2)];
    await contentSync.run('videos', { trigger: 'manual' });

    const problem = 'Row 3 of the Videos sheet has no usable YouTube link';
    videos.items = [video(1, { title: 'Renamed' }), video(2, { key: 'oops', problem })];
    await contentSync.run('videos', { trigger: 'manual' });

    const rows = await sql`SELECT title FROM videos`;
    expect(rows.map((row) => row.title)).toEqual(['Renamed']);
    expect(emails()).toMatchObject([{ details: { failures: [`Video 2: Error: ${problem}`] } }]);
  });

  it('names an item it could not remove by its key', async () => {
    shows.items = [show(1), show(2)];
    await contentSync.run('shows', { trigger: 'manual' });
    await sql`CREATE RULE keep_shows AS ON DELETE TO events DO INSTEAD SELECT 1 / 0`;
    try {
      shows.items = [show(1)];
      await contentSync.run('shows', { trigger: 'cron' });
      await contentSync.run('shows', { trigger: 'webhook' });
    } finally {
      await sql`DROP RULE keep_shows ON events`;
    }
    expect(emails()).toMatchObject([{ details: { failures: [expect.stringContaining('(show-2)')] } }]);
  });

  it('tries again on the next failed run when the email does not go out', async () => {
    vi.mocked(sendWebhookAlert).mockResolvedValueOnce(false);
    shows.error = new Error('Google is down');
    await contentSync.run('shows', { trigger: 'cron' });
    await contentSync.run('shows', { trigger: 'cron' });
    await contentSync.run('shows', { trigger: 'cron' });

    expect(emails()).toHaveLength(2);
    expect((await logs()).map((l) => l.message)).toEqual([
      'Error: Google is down',
      'Error: Google is down (whole run failure emailed)',
      'Error: Google is down (whole run failure emailed)',
    ]);
  });

  it('emails when the last run failed before failures were emailed about', async () => {
    await sql`INSERT INTO sync_log (sync_type, status, message) VALUES ('calendar', 'error', 'Error: Google is down')`;
    shows.error = new Error('Google is down');
    await contentSync.run('shows', { trigger: 'cron' });
    await contentSync.run('shows', { trigger: 'cron' });
    expect(emails()).toHaveLength(1);
  });

  it('describes 10 failures and counts the rest', async () => {
    shows.items = many(12, badShow);
    await contentSync.run('shows', { trigger: 'cron' });

    const { failures } = emails()[0].details as { failures: string[] };
    expect(failures).toHaveLength(11);
    expect(failures.at(-1)).toBe('and 2 more');
  });

  it('emails once while runs keep failing, and again if they break after recovering', async () => {
    shows.items = [badShow(1)];
    await contentSync.run('shows', { trigger: 'cron' });
    await contentSync.run('shows', { trigger: 'cron' });
    expect(emails()).toHaveLength(1);
    expect(reportError).toHaveBeenCalledTimes(2);

    shows.items = [show(1)];
    await contentSync.run('shows', { trigger: 'cron' });
    expect(emails()).toHaveLength(1);

    shows.items = [badShow(1)];
    await contentSync.run('shows', { trigger: 'webhook' });
    expect(emails()).toHaveLength(2);
  });

  it('emails again when some items were failing and then the whole run fails, but not the other way round', async () => {
    shows.items = [badShow(1)];
    await contentSync.run('shows', { trigger: 'manual' });
    shows.error = new Error('Google is down');
    await contentSync.run('shows', { trigger: 'manual' });
    await contentSync.run('shows', { trigger: 'manual' });
    shows.error = null;
    await contentSync.run('shows', { trigger: 'manual' });

    expect(emails().map(({ message }) => message.split('.')[0])).toEqual([
      'Not all shows could be synced',
      'The sync of shows failed, so the site may be out of date',
    ]);
  });

  it('emails about one content type while another is already failing', async () => {
    shows.error = new Error('Google is down');
    videos.error = new Error('Google is down');
    await contentSync.run('shows', { trigger: 'cron' });
    await contentSync.run('videos', { trigger: 'cron' });
    expect(emails()).toHaveLength(2);
  });

  it('still emails when the database is down', async () => {
    await sql`ALTER TABLE sync_log RENAME TO sync_log_away`;
    try {
      const result = await contentSync.run('shows', { trigger: 'cron' });
      expect(result.outcome).toBe('failed');
      expect(emails()).toMatchObject([{ type: 'sync_failed' }]);
    } finally {
      await sql`ALTER TABLE sync_log_away RENAME TO sync_log`;
    }
  });
});

describe('photos', () => {
  it('processes a photo once, then only refreshes its details', async () => {
    photos.items = [photo(0)];
    await contentSync.run('photos', { trigger: 'manual' });
    photos.items = [photo(0, { title: 'Renamed', orderIndex: 7 })];
    await contentSync.run('photos', { trigger: 'manual' });

    expect(photoAssets.storeCalls).toEqual(['photo-0']);
    const [row] = await sql`SELECT * FROM photos`;
    expect(row).toMatchObject({
      title: 'Renamed',
      alt_text: 'Renamed',
      category: 'performance',
      order_index: 7,
      optimized_url: 'https://blob.test/photo-0.webp',
      width: 800,
      height: 600,
    });
  });

  it('counts a photo that cannot be decoded without failing the run', async () => {
    photos.items = [photo(0), photo(1)];
    photoAssets.unsupported.add('photo-0');
    expect(await contentSync.run('photos', { trigger: 'manual' })).toMatchObject({
      success: true,
      details: { created: 1, unsupported: 1, failed: 0 },
    });
    expect(reportError).not.toHaveBeenCalled();
  });

  it('retries a photo that failed on the next run', async () => {
    photos.items = [photo(0), photo(1)];
    photoAssets.failing.add('photo-0');
    expect(await contentSync.run('photos', { trigger: 'manual' })).toMatchObject({
      success: false,
      details: { created: 1, failed: 1 },
    });
    photoAssets.failing.clear();
    expect((await contentSync.run('photos', { trigger: 'manual' })).details).toMatchObject({
      created: 1,
      unchanged: 1,
    });
  });

  it('defers new photos once the time budget is spent, and the next run takes them', async () => {
    photos.items = [photo(0)];
    await contentSync.run('photos', { trigger: 'manual' });

    vi.useFakeTimers({ toFake: ['Date'] });
    photoAssets.onStore = () => vi.setSystemTime(Date.now() + 30_000);
    photos.items = [photo(0, { title: 'Renamed' }), ...many(4, (n) => photo(n + 1))];

    // 45 seconds by default: photos start at 0s and 30s, and the other two wait
    expect(await contentSync.run('photos', { trigger: 'webhook' })).toMatchObject({
      success: true,
      outcome: 'synced',
      details: { created: 2, updated: 1, deferred: 2 },
    });
    expect((await contentSync.run('photos', { trigger: 'manual', budgetMs: 270_000 })).details).toMatchObject({
      created: 2,
      deferred: 0,
    });
  });

  it('deletes the image of a removed photo, and does not fail the run when that goes wrong', async () => {
    photos.items = many(3, photo);
    await contentSync.run('photos', { trigger: 'manual' });
    photos.items = [photo(0), photo(1)];
    await contentSync.run('photos', { trigger: 'manual' });
    expect(photoAssets.hosted.has('https://blob.test/photo-2.webp')).toBe(false);

    photoAssets.failRemovals = true;
    photos.items = [photo(0)];
    expect(await contentSync.run('photos', { trigger: 'manual' })).toMatchObject({
      success: true,
      details: { removed: 1, failed: 0 },
    });
    expect(await count('photos')).toBe(1);
  });
});
