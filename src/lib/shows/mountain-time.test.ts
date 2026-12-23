import { describe, expect, it } from 'vitest';
import { googleInstant, mountainDate, showTimes, storedDate, toStoredStart } from './mountain-time';

describe('mountainDate', () => {
  it('stays on the show day through the evening, after the UTC date has rolled over', () => {
    // 5:30 PM MST on Jan 28 is already Jan 29 in UTC.
    expect(mountainDate(new Date('2027-01-29T00:30:00Z'))).toBe('2027-01-28');
    // 11:59 PM MDT on Jul 1.
    expect(mountainDate(new Date('2027-07-02T05:59:00Z'))).toBe('2027-07-01');
  });

  it('moves to the next day at midnight Mountain Time', () => {
    expect(mountainDate(new Date('2027-01-29T07:00:00Z'))).toBe('2027-01-29');
  });
});

describe('toStoredStart', () => {
  it.each([
    { name: 'summer', dateTime: '2026-08-15T02:00:00Z', stored: { date: '2026-08-14', time: '8:00 PM' } },
    { name: 'winter', dateTime: '2026-01-15T02:00:00Z', stored: { date: '2026-01-14', time: '7:00 PM' } },
    { name: 'Mountain', dateTime: '2026-08-14T20:00:00-06:00', stored: { date: '2026-08-14', time: '8:00 PM' } },
    { name: 'East Coast', dateTime: '2026-08-15T00:30:00-04:00', stored: { date: '2026-08-14', time: '10:30 PM' } },
  ])('reads both the date and the time of a $name start in Mountain Time', ({ dateTime, stored }) => {
    expect(toStoredStart({ dateTime })).toEqual(stored);
  });

  it('keeps the date of an all-day event', () => {
    expect(toStoredStart({ date: '2026-08-15' })).toEqual({ date: '2026-08-15', time: 'All Day' });
  });

  it.each([undefined, {}, { date: null, dateTime: null }, { dateTime: 'soon' }])('is null for %j', (start) => {
    expect(toStoredStart(start)).toBeNull();
  });
});

describe('googleInstant', () => {
  it('reads a timed start or end', () => {
    expect(googleInstant({ dateTime: '2026-08-14T22:00:00-06:00' })).toEqual(new Date('2026-08-15T04:00:00Z'));
  });

  it.each([undefined, {}, { date: '2026-08-15' }, { dateTime: 'soon' }])('is null for %j', (time) => {
    expect(googleInstant(time)).toBeNull();
  });
});

describe('storedDate', () => {
  it('reads a string, or a Date the driver parsed as local midnight', () => {
    expect(storedDate('2026-12-05')).toBe('2026-12-05');
    expect(storedDate(new Date(2026, 11, 5))).toBe('2026-12-05');
  });
});

describe('showTimes', () => {
  it.each([
    { name: 'standard time', date: '2026-12-05', time: '7:00 PM', isoStart: '2026-12-05T19:00:00-07:00' },
    { name: 'daylight time', date: '2026-07-04', time: '7:30 PM', isoStart: '2026-07-04T19:30:00-06:00' },
    { name: 'the day DST starts', date: '2026-03-08', time: '8:00 PM', isoStart: '2026-03-08T20:00:00-06:00' },
    { name: 'the day DST ends', date: '2026-11-01', time: '8:00 PM', isoStart: '2026-11-01T20:00:00-07:00' },
    { name: 'noon', date: '2026-12-05', time: '12:00 PM', isoStart: '2026-12-05T12:00:00-07:00' },
    { name: 'just after midnight', date: '2026-12-05', time: '12:15 AM', isoStart: '2026-12-05T00:15:00-07:00' },
  ])('gives the exact start in $name', ({ date, time, isoStart }) => {
    const times = showTimes({ date, time });
    expect(times.isoStart).toBe(isoStart);
    expect(times.start).toEqual(new Date(isoStart));
    expect(times.end.getTime() - times.start.getTime()).toBe(3 * 60 * 60 * 1000);
    expect(times.allDay).toBe(false);
  });

  it('gives an all-day show the whole Mountain Time day and only a date', () => {
    expect(showTimes({ date: '2026-12-31', time: 'All Day' })).toEqual({
      start: new Date('2026-12-31T07:00:00Z'),
      end: new Date('2027-01-01T07:00:00Z'),
      allDay: true,
      isoStart: '2026-12-31',
      isoEnd: null,
      startLabel: null,
      timeLabel: null,
    });
  });

  it.each([
    { name: 'the same evening', endsAt: '2026-12-05T21:00:00-07:00', label: '7:00 PM – 9:00 PM' },
    { name: 'after midnight', endsAt: '2026-12-06T01:15:00-07:00', label: '7:00 PM – 1:15 AM' },
  ])('uses a real end $name', ({ endsAt, label }) => {
    expect(showTimes({ date: '2026-12-05', time: '7:00 PM' }, new Date(endsAt))).toMatchObject({
      end: new Date(endsAt),
      isoEnd: endsAt,
      startLabel: '7:00 PM',
      timeLabel: label,
    });
  });

  it('gives a show that runs through a DST change the right offset at each end', () => {
    const endsAt = new Date('2026-11-01T01:30:00-07:00');
    expect(showTimes({ date: '2026-10-31', time: '10:00 PM' }, endsAt)).toMatchObject({
      isoStart: '2026-10-31T22:00:00-06:00',
      isoEnd: '2026-11-01T01:30:00-07:00',
    });
  });

  it.each([
    ['missing', null],
    ['the same as the start', new Date('2026-12-05T19:00:00-07:00')],
    ['before the start', new Date('2026-12-05T18:00:00-07:00')],
  ])('assumes three hours and shows only the start when the end is %s', (_, endsAt) => {
    expect(showTimes({ date: '2026-12-05', time: '7:00 PM' }, endsAt)).toMatchObject({
      end: new Date('2026-12-05T22:00:00-07:00'),
      isoEnd: null,
      timeLabel: '7:00 PM',
    });
  });

  it('reads back the start it stored', () => {
    const dateTime = '2026-08-15T02:00:00.000Z';
    expect(showTimes(toStoredStart({ dateTime })!).start.toISOString()).toBe(dateTime);
  });
});
