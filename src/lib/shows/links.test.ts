import { describe, it, expect } from 'vitest';
import { buildIcs, directionsUrl, googleCalendarUrl, icsFilename, icsUrl } from './links';
import { testShow } from './test-show';

const show = testShow();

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

  it('ends when the show really does', () => {
    const url = new URL(googleCalendarUrl(testShow({ ends_at: new Date('2026-12-06T04:00:00Z') })));
    expect(url.searchParams.get('dates')).toBe('20261206T020000Z/20261206T040000Z');
  });

  it('uses whole dates for an all-day show', () => {
    const url = new URL(googleCalendarUrl(testShow({ time: 'All Day', date: '2026-12-31' })));
    expect(url.searchParams.get('dates')).toBe('20261231/20270101');
  });
});

describe('buildIcs', () => {
  it('builds a valid single-event calendar with CRLF line endings', () => {
    const ics = buildIcs(show);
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
    const ics = buildIcs(testShow({ time: 'All Day', venue: null, address: null }));
    expect(ics).toContain('DTSTART;VALUE=DATE:20261205\r\n');
    expect(ics).toContain('DTEND;VALUE=DATE:20261206\r\n');
    expect(ics).not.toContain('LOCATION:');
  });

  it('escapes special characters and folds long lines at 75 octets', () => {
    const ics = buildIcs(testShow({ title: 'Songs; stories, and more', description: 'é'.repeat(100) }));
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
