import { describe, it, expect } from 'vitest';
import {
  buildIcs,
  directionsUrl,
  getShowTiming,
  googleCalendarUrl,
  icsFilename,
  icsUrl,
  mountainDateKey,
  mountainTimeToUtc,
  parseShowTime,
  toDateKey,
  type ShowLike,
} from './event-links';

const show: ShowLike = {
  id: 42,
  google_event_id: 'gcal-abc',
  title: 'Live at The Whiskey Barrel',
  date: '2026-12-05',
  time: '7:00 PM',
  venue: 'The Whiskey Barrel',
  address: '123 Main St, Fort Collins, CO',
  description: 'An intimate acoustic set.',
  ticket_url: 'https://example.com/tickets/1',
};

describe('toDateKey', () => {
  it('keeps the date part of a date string', () => {
    expect(toDateKey('2026-12-05')).toBe('2026-12-05');
    expect(toDateKey('2026-12-05T00:00:00.000Z')).toBe('2026-12-05');
  });

  it('reads a Date (as node-postgres returns DATE columns) by its local calendar day', () => {
    expect(toDateKey(new Date(2026, 11, 5))).toBe('2026-12-05');
  });
});

describe('parseShowTime', () => {
  it.each([
    ['7:00 PM', { hour: 19, minute: 0 }],
    ['7 PM', { hour: 19, minute: 0 }],
    ['7:30pm', { hour: 19, minute: 30 }],
    ['12:00 PM', { hour: 12, minute: 0 }],
    ['12:15 AM', { hour: 0, minute: 15 }],
    ['9:00 a.m.', { hour: 9, minute: 0 }],
  ])('parses %s', (input, expected) => {
    expect(parseShowTime(input)).toEqual(expected);
  });

  it.each(['All Day', 'TBD', '', '13:00 PM', '7:75 PM'])('returns null for %j', (input) => {
    expect(parseShowTime(input)).toBeNull();
  });
});

describe('mountainTimeToUtc', () => {
  it('uses MST (UTC-7) in winter', () => {
    expect(mountainTimeToUtc('2026-12-05', 19, 0).toISOString()).toBe('2026-12-06T02:00:00.000Z');
  });

  it('uses MDT (UTC-6) in summer', () => {
    expect(mountainTimeToUtc('2026-07-04', 19, 30).toISOString()).toBe('2026-07-05T01:30:00.000Z');
  });

  it('handles the day DST starts', () => {
    // 2026-03-08: clocks jump from 2:00 to 3:00 MST->MDT, so 8 PM is MDT.
    expect(mountainTimeToUtc('2026-03-08', 20, 0).toISOString()).toBe('2026-03-09T02:00:00.000Z');
  });
});

describe('mountainDateKey', () => {
  it('stays on the show day through the evening, after the UTC date has rolled over', () => {
    // 5:30 PM MST on Jan 28 is already Jan 29 in UTC.
    expect(mountainDateKey(new Date('2027-01-29T00:30:00Z'))).toBe('2027-01-28');
    // 11:59 PM MDT on Jul 1.
    expect(mountainDateKey(new Date('2027-07-02T05:59:00Z'))).toBe('2027-07-01');
  });

  it('moves to the next day at midnight Mountain Time', () => {
    expect(mountainDateKey(new Date('2027-01-29T07:00:00Z'))).toBe('2027-01-29');
  });
});

describe('getShowTiming', () => {
  it('gives a timed show a three-hour slot', () => {
    const timing = getShowTiming(show);
    expect(timing.allDay).toBe(false);
    expect(timing.start.toISOString()).toBe('2026-12-06T02:00:00.000Z');
    expect(timing.end.toISOString()).toBe('2026-12-06T05:00:00.000Z');
  });

  it('treats all-day and TBD shows as the whole Mountain Time day', () => {
    for (const time of ['All Day', 'TBD']) {
      const timing = getShowTiming({ date: '2026-12-05', time });
      expect(timing.allDay).toBe(true);
      expect(timing.start.toISOString()).toBe('2026-12-05T07:00:00.000Z');
      expect(timing.end.toISOString()).toBe('2026-12-06T07:00:00.000Z');
    }
  });
});

describe('directionsUrl', () => {
  it('points Google Maps at the address', () => {
    expect(directionsUrl(show)).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=123%20Main%20St%2C%20Fort%20Collins%2C%20CO'
    );
  });

  it('falls back to the venue name, and to null with neither', () => {
    expect(directionsUrl({ venue: 'Old Town Square', address: null })).toContain('destination=Old%20Town%20Square');
    expect(directionsUrl({ venue: null, address: '  ' })).toBeNull();
  });
});

describe('googleCalendarUrl', () => {
  it('prefills a Google Calendar event in UTC', () => {
    const url = new URL(googleCalendarUrl(show));
    expect(url.origin + url.pathname).toBe('https://calendar.google.com/calendar/render');
    expect(url.searchParams.get('action')).toBe('TEMPLATE');
    expect(url.searchParams.get('text')).toBe(show.title);
    expect(url.searchParams.get('dates')).toBe('20261206T020000Z/20261206T050000Z');
    expect(url.searchParams.get('location')).toBe(show.address);
    expect(url.searchParams.get('details')).toContain('Tickets: https://example.com/tickets/1');
  });

  it('uses whole dates for an all-day show', () => {
    const url = new URL(googleCalendarUrl({ ...show, time: 'All Day', date: '2026-12-31' }));
    expect(url.searchParams.get('dates')).toBe('20261231/20270101');
  });
});

describe('buildIcs', () => {
  const now = new Date('2026-11-30T12:00:00Z');

  it('builds a valid single-event calendar with CRLF line endings', () => {
    const ics = buildIcs(show, now);
    const lines = ics.split('\r\n');
    expect(lines[0]).toBe('BEGIN:VCALENDAR');
    expect(lines).toContain('UID:gcal-abc@kelsokellymusic.com');
    expect(lines).toContain('DTSTAMP:20261130T120000Z');
    expect(lines).toContain('DTSTART:20261206T020000Z');
    expect(lines).toContain('DTEND:20261206T050000Z');
    expect(lines).toContain('SUMMARY:Live at The Whiskey Barrel');
    expect(lines).toContain('LOCATION:123 Main St\\, Fort Collins\\, CO');
    expect(lines).toContain('URL:https://example.com/tickets/1');
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics.replace(/\r\n/g, '')).not.toMatch(/\n/);
  });

  it('uses DATE values for all-day shows and omits a missing location', () => {
    const ics = buildIcs({ ...show, time: 'All Day', venue: null, address: null }, now);
    expect(ics).toContain('DTSTART;VALUE=DATE:20261205\r\n');
    expect(ics).toContain('DTEND;VALUE=DATE:20261206\r\n');
    expect(ics).not.toContain('LOCATION:');
  });

  it('escapes special characters and folds long lines at 75 octets', () => {
    const ics = buildIcs({ ...show, title: 'Songs; stories, and more', description: 'é'.repeat(100) }, now);
    expect(ics).toContain('SUMMARY:Songs\\; stories\\, and more');
    for (const line of ics.split('\r\n')) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    }
    // Unfolding restores the original text without splitting a character.
    expect(ics.replace(/\r\n /g, '')).toContain(`DESCRIPTION:${'é'.repeat(100)}`);
  });
});

describe('icsUrl and icsFilename', () => {
  it('links to the download route with a readable filename', () => {
    expect(icsUrl(show)).toBe('/api/events/42/ics');
    expect(icsFilename(show)).toBe('live-at-the-whiskey-barrel-2026-12-05.ics');
    expect(icsFilename({ title: '!!!', date: '2026-12-05' })).toBe('kelso-kelly-show-2026-12-05.ics');
  });
});
