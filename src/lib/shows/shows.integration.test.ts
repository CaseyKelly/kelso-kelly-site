import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { upsertShow } from '@/lib/content-sync/store';
import { sql } from '@/lib/db';
import { getPastShows, getShow, getUpcomingShows } from './index';

const add = (title: string, date: string, time = '7:00 PM') =>
  upsertShow({ key: title, title, start: { date, time }, endsAt: null });
const titles = (shows: { title: string }[]): string[] => shows.map((show) => show.title);

beforeEach(async () => {
  await sql`TRUNCATE events RESTART IDENTITY`;
});

afterEach(() => {
  vi.useRealTimers();
});

describe('getUpcomingShows and getPastShows', () => {
  it('keeps a show upcoming until midnight Mountain Time, after the UTC date has rolled over', async () => {
    await add('yesterday', '2020-05-31');
    await add('tonight', '2020-06-01', '8:00 PM');

    // 7 PM MDT on June 1 is already June 2 in UTC.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2020-06-02T01:00:00Z') });
    expect(titles(await getUpcomingShows())).toEqual(['tonight']);
    expect(titles(await getPastShows())).toEqual(['yesterday']);

    vi.setSystemTime(new Date('2020-06-02T06:00:00Z'));
    expect(titles(await getUpcomingShows())).toEqual([]);
    expect(titles(await getPastShows())).toEqual(['tonight', 'yesterday']);
  });

  it('orders shows on the same day by start time, earliest first upcoming and latest first past', async () => {
    for (const year of ['2020', '2099']) {
      await add(`${year} evening`, `${year}-07-25`);
      await add(`${year} next day`, `${year}-07-26`, '9:00 AM');
      await add(`${year} morning`, `${year}-07-25`, '9:00 AM');
      await add(`${year} noon`, `${year}-07-25`, '12:00 PM');
    }
    expect(titles(await getUpcomingShows())).toEqual(['2099 morning', '2099 noon', '2099 evening', '2099 next day']);
    expect(titles(await getPastShows())).toEqual(['2020 next day', '2020 evening', '2020 noon', '2020 morning']);
  });
});

describe('getShow', () => {
  it('returns the show on the right calendar day, or null for an unknown id', async () => {
    await upsertShow({
      key: 'a',
      title: 'Live at The Aggie',
      start: { date: '2026-08-15', time: '7:00 PM' },
      endsAt: new Date('2026-08-16T03:00:00Z'),
    });
    const [{ id }] = await sql`SELECT id FROM events`;

    expect(await getShow(id)).toMatchObject({
      id,
      title: 'Live at The Aggie',
      date: '2026-08-15',
      timeLabel: '7:00 PM – 9:00 PM',
      isoStart: '2026-08-15T19:00:00-06:00',
      isoEnd: '2026-08-15T21:00:00-06:00',
      dateLabels: { month: 'AUG', day: '15', short: 'Sat, Aug 15', long: 'Saturday, August 15, 2026' },
    });
    expect(await getShow(id + 1000)).toBeNull();
  });
});
