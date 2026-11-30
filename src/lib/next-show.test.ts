import { describe, it, expect } from 'vitest';
import { countdownState, pickCurrentShow, toCountdownShow, type CountdownShow } from './next-show';
import type { ShowLike } from './event-links';

const base: ShowLike = {
  id: 1,
  google_event_id: 'g1',
  title: 'Live at The Whiskey Barrel',
  date: '2026-12-05',
  time: '7:00 PM',
  venue: 'The Whiskey Barrel',
  address: null,
  description: null,
  ticket_url: null,
};

const ms = (iso: string): number => new Date(iso).getTime();

describe('toCountdownShow', () => {
  it('captures the start, end and display labels', () => {
    expect(toCountdownShow(base)).toEqual({
      id: 1,
      title: 'Live at The Whiskey Barrel',
      venue: 'The Whiskey Barrel',
      startMs: ms('2026-12-06T02:00:00Z'),
      endMs: ms('2026-12-06T05:00:00Z'),
      allDay: false,
      dateLabel: 'Sat, Dec 5',
      timeLabel: '7:00 PM',
    });
  });

  it('has no time label for an all-day show', () => {
    expect(toCountdownShow({ ...base, time: 'All Day' }).timeLabel).toBeNull();
  });
});

describe('pickCurrentShow', () => {
  const first = toCountdownShow(base);
  const second = toCountdownShow({ ...base, id: 2, date: '2026-12-12' });

  it('picks the earliest show that has not finished', () => {
    expect(pickCurrentShow([second, first], ms('2026-12-01T00:00:00Z'))?.id).toBe(1);
    // During the first show it's still the current one...
    expect(pickCurrentShow([first, second], ms('2026-12-06T04:00:00Z'))?.id).toBe(1);
    // ...and once it ends the countdown moves on.
    expect(pickCurrentShow([first, second], ms('2026-12-06T05:00:00Z'))?.id).toBe(2);
  });

  it('returns null when every show is over', () => {
    expect(pickCurrentShow([first], ms('2027-01-01T00:00:00Z'))).toBeNull();
    expect(pickCurrentShow([], 0)).toBeNull();
  });
});

describe('countdownState', () => {
  const show: CountdownShow = toCountdownShow(base); // 7 PM MST Dec 5 = 02:00Z Dec 6

  it('counts down days, hours, minutes and seconds', () => {
    expect(countdownState(show, ms('2026-12-02T23:58:55Z'))).toEqual({
      phase: 'upcoming',
      days: 3,
      hours: 2,
      minutes: 1,
      seconds: 5,
    });
  });

  it('is "today" on the day of the show in Mountain Time, even when UTC is a day behind or ahead', () => {
    // 9 AM MST Dec 5
    expect(countdownState(show, ms('2026-12-05T16:00:00Z'))).toMatchObject({ phase: 'today', hours: 10 });
    // 11:30 PM MST Dec 4 is the day before
    expect(countdownState(show, ms('2026-12-05T06:30:00Z')).phase).toBe('upcoming');
  });

  it('is "live" once a timed show starts', () => {
    expect(countdownState(show, ms('2026-12-06T02:30:00Z'))).toEqual({
      phase: 'live',
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
    });
  });

  it('is "today" all day for an all-day show', () => {
    const allDay = toCountdownShow({ ...base, time: 'All Day' });
    expect(countdownState(allDay, ms('2026-12-05T20:00:00Z')).phase).toBe('today');
  });
});
