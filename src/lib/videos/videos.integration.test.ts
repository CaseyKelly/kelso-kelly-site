import { beforeEach, expect, it } from 'vitest';
import { sql } from '@/lib/db';
import { getVideos } from './index';

beforeEach(async () => {
  await sql`TRUNCATE videos RESTART IDENTITY`;
});

it('lists videos in sheet order with their YouTube IDs, leaving out any that cannot play', async () => {
  await sql`
    INSERT INTO videos (title, youtube_url, description, order_index) VALUES
      ('Second', 'https://www.youtube.com/shorts/BgaKuVdQZRA', NULL, 3),
      ('First', 'https://youtu.be/dQw4w9WgXcQ', 'Full set', 2),
      ('Broken', 'https://www.youtube.com/@kelsokelly', NULL, 1)
  `;
  expect(await getVideos()).toEqual([
    { id: 2, title: 'First', description: 'Full set', youtubeId: 'dQw4w9WgXcQ' },
    { id: 1, title: 'Second', description: null, youtubeId: 'BgaKuVdQZRA' },
  ]);
});
