import { beforeEach, describe, expect, it } from 'vitest';
import { sql } from '@/lib/db';
import { updatePhotoMetadata, upsertPhoto, upsertShow, upsertVideo } from './store';
import type { PhotoItem, ShowItem, VideoItem } from './types';

beforeEach(async () => {
  await sql`TRUNCATE events, photos, videos RESTART IDENTITY`;
});

const show: ShowItem = {
  key: 'evt-1',
  title: 'Live at The Aggie',
  start: { date: '2026-08-15', time: '7:00 PM' },
  endsAt: new Date('2026-08-16T03:00:00Z'),
  venue: 'The Aggie Theatre',
  address: '204 S College Ave',
  description: 'A great show',
  ticketUrl: 'https://example.com/tickets',
};
const photo: PhotoItem = {
  key: 'photo-1',
  filename: 'live.jpg',
  mimeType: 'image/jpeg',
  title: 'Live Performance',
  orderIndex: 0,
};
const asset = { url: 'https://blob.example.com/photo-1.webp', width: 1920, height: 1080 };
const video: VideoItem = {
  key: 'https://youtu.be/dQw4w9WgXcQ',
  title: 'Live at The Aggie',
  thumbnailUrl: 'https://img.youtube.com/vi/dQw4w9WgXcQ/maxresdefault.jpg',
  description: 'Full set',
  category: 'live',
  orderIndex: 0,
};

const tick = () => new Promise((resolve) => setTimeout(resolve, 20));

describe('upsertShow', () => {
  const updatedAt = async () => new Date((await sql`SELECT updated_at FROM events`)[0].updated_at).getTime();

  it('bumps updated_at only when something changed', async () => {
    expect(await upsertShow(show)).toBe('created');
    const created = await updatedAt();
    await tick();

    expect(await upsertShow(show)).toBe('unchanged');
    expect(await updatedAt()).toBe(created);

    expect(await upsertShow({ ...show, title: 'Rescheduled' })).toBe('updated');
    expect(await updatedAt()).toBeGreaterThan(created);
  });

  it.each([
    { title: 'New' },
    { start: { date: '2026-08-16', time: '7:00 PM' } },
    { start: { date: '2026-08-15', time: '8:00 PM' } },
    { endsAt: new Date('2026-08-16T04:00:00Z') },
    { endsAt: null },
    { venue: undefined },
    { address: undefined },
    { description: undefined },
    { ticketUrl: undefined },
  ])('notices a change to %o', async (change) => {
    await upsertShow(show);
    expect(await upsertShow({ ...show, ...change })).toBe('updated');
    expect(await upsertShow({ ...show, ...change })).toBe('unchanged');
  });
});

describe('upsertPhoto', () => {
  it('reports created, unchanged and updated', async () => {
    expect(await upsertPhoto(photo, asset)).toBe('created');
    expect(await upsertPhoto(photo, asset)).toBe('unchanged');
    expect(await upsertPhoto(photo, { ...asset, width: 100 })).toBe('updated');
  });
});

describe('upsertVideo', () => {
  it.each([
    { title: 'New' },
    { thumbnailUrl: undefined },
    { description: undefined },
    { category: undefined },
    { orderIndex: 5 },
  ])('notices a change to %o', async (change) => {
    expect(await upsertVideo(video)).toBe('created');
    expect(await upsertVideo(video)).toBe('unchanged');
    expect(await upsertVideo({ ...video, ...change })).toBe('updated');
  });
});

describe('updatePhotoMetadata', () => {
  it('updates only changed rows, leaving images and other rows alone', async () => {
    await upsertPhoto({ ...photo, key: 'a' }, asset);
    await upsertPhoto({ ...photo, key: 'b' }, asset);
    const [before] = await sql`SELECT updated_at FROM photos WHERE google_drive_id = 'a'`;
    await tick();

    const updated = await updatePhotoMetadata([
      { ...photo, key: 'a' },
      { ...photo, key: 'b', title: 'Renamed', orderIndex: 5 },
      { ...photo, key: 'not-stored' },
    ]);

    expect(updated).toBe(1);
    const rows = await sql`SELECT * FROM photos ORDER BY google_drive_id`;
    expect(rows).toHaveLength(2);
    expect(rows[0].updated_at).toEqual(before.updated_at);
    expect(rows[1]).toMatchObject({ title: 'Renamed', alt_text: 'Renamed', order_index: 5, optimized_url: asset.url });
  });

  it('does nothing for an empty list', async () => {
    expect(await updatePhotoMetadata([])).toBe(0);
  });
});
