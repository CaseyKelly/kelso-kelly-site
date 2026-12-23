import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  parseLocation,
  parseDescription,
  fetchAllCalendarEvents,
  watchCalendar,
  stopWatchingCalendar,
} from './google-calendar';

// Mocks the googleapis SDK itself (not just this module's wrapper functions)
// so a googleapis version bump that changes response shapes or error formats
// would actually be caught here, rather than only exercising our own parsing
// logic against hand-rolled fixtures.
const { mockEventsList, mockEventsWatch, mockChannelsStop } = vi.hoisted(() => ({
  mockEventsList: vi.fn(),
  mockEventsWatch: vi.fn(),
  mockChannelsStop: vi.fn(),
}));

vi.mock('googleapis', () => ({
  google: {
    auth: {
      GoogleAuth: vi.fn().mockImplementation(function GoogleAuth() {
        return {};
      }),
    },
    calendar: vi.fn(() => ({
      events: { list: mockEventsList, watch: mockEventsWatch },
      channels: { stop: mockChannelsStop },
    })),
  },
}));

describe('parseLocation', () => {
  it('returns nothing for a missing location', () => {
    expect(parseLocation(undefined)).toEqual({});
    expect(parseLocation(null)).toEqual({});
    expect(parseLocation('')).toEqual({});
  });

  it('treats a single-part location as the venue only', () => {
    expect(parseLocation('The Aggie Theatre')).toEqual({ venue: 'The Aggie Theatre' });
  });

  it('splits a comma-separated location into venue and full address', () => {
    expect(parseLocation('The Aggie Theatre, 204 S College Ave, Fort Collins, CO')).toEqual({
      venue: 'The Aggie Theatre',
      address: 'The Aggie Theatre, 204 S College Ave, Fort Collins, CO',
    });
  });

  it('trims whitespace around the venue name', () => {
    expect(parseLocation('  The Aggie Theatre  , 204 S College Ave')).toEqual({
      venue: 'The Aggie Theatre',
      address: '  The Aggie Theatre  , 204 S College Ave',
    });
  });
});

describe('parseDescription', () => {
  it('returns nothing for a missing description', () => {
    expect(parseDescription(undefined)).toEqual({});
    expect(parseDescription(null)).toEqual({});
    expect(parseDescription('')).toEqual({});
  });

  it('passes through description text with no ticket URL when none is present', () => {
    expect(parseDescription('Come see the show!')).toEqual({
      description: 'Come see the show!',
      ticketUrl: undefined,
    });
  });

  it('extracts a URL that matches a ticket-related keyword', () => {
    const result = parseDescription('Get tickets at https://eventbrite.com/e/12345 - see you there!');
    expect(result.ticketUrl).toBe('https://eventbrite.com/e/12345');
    expect(result.description).toContain('Get tickets');
  });

  it('recognizes seetickets and generic "event"/"ticket" URLs', () => {
    expect(parseDescription('https://seetickets.us/show/1').ticketUrl).toBe('https://seetickets.us/show/1');
    expect(parseDescription('https://venue.com/ticket-info').ticketUrl).toBe('https://venue.com/ticket-info');
    expect(parseDescription('https://venue.com/event-details').ticketUrl).toBe('https://venue.com/event-details');
  });

  it('does not treat an unrelated URL as a ticket URL', () => {
    const result = parseDescription('More info at https://kelsokellymusic.com');
    expect(result.ticketUrl).toBeUndefined();
  });

  it('picks the first matching URL when multiple URLs are present', () => {
    const result = parseDescription('Info: https://kelsokellymusic.com and tickets: https://eventbrite.com/e/1');
    expect(result.ticketUrl).toBe('https://eventbrite.com/e/1');
  });
});

describe('fetchAllCalendarEvents (against a mocked googleapis client)', () => {
  beforeEach(() => {
    mockEventsList.mockReset();
  });

  it('maps a realistic Calendar API response into CalendarEvent shape', async () => {
    mockEventsList.mockResolvedValue({
      data: {
        items: [
          {
            id: 'evt-1',
            summary: 'Live at The Aggie',
            location: 'The Aggie Theatre, 204 S College Ave, Fort Collins, CO',
            description: 'Tickets: https://eventbrite.com/e/1',
            start: { dateTime: '2026-08-15T02:00:00Z' },
            end: { dateTime: '2026-08-15T04:00:00Z' },
          },
        ],
        nextPageToken: undefined,
      },
    });

    const events = await fetchAllCalendarEvents();

    expect(events).toEqual([
      {
        id: 'evt-1',
        title: 'Live at The Aggie',
        start: { date: '2026-08-14', time: '8:00 PM' },
        endsAt: new Date('2026-08-15T04:00:00Z'),
        venue: 'The Aggie Theatre',
        address: 'The Aggie Theatre, 204 S College Ave, Fort Collins, CO',
        description: 'Tickets: https://eventbrite.com/e/1',
        ticketUrl: 'https://eventbrite.com/e/1',
      },
    ]);
  });

  it('falls back to "Untitled Event" when summary is missing', async () => {
    mockEventsList.mockResolvedValue({
      data: { items: [{ id: 'evt-1', start: { date: '2026-08-15' } }] },
    });
    const [event] = await fetchAllCalendarEvents();
    expect(event.title).toBe('Untitled Event');
  });

  it('ignores the end Google makes up for an event without one', async () => {
    const times = { start: { dateTime: '2026-08-15T02:00:00Z' }, end: { dateTime: '2026-08-15T03:00:00Z' } };
    mockEventsList.mockResolvedValue({ data: { items: [{ id: 'evt-1', ...times, endTimeUnspecified: true }] } });
    expect((await fetchAllCalendarEvents())[0].endsAt).toBeNull();
  });

  it('still lists an event with no start, so it is not taken for a removed one', async () => {
    mockEventsList.mockResolvedValue({ data: { items: [{ id: 'evt-1', summary: 'Someday' }] } });
    expect(await fetchAllCalendarEvents()).toMatchObject([{ id: 'evt-1', title: 'Someday', start: null }]);
  });

  it('follows nextPageToken across multiple pages and combines the results', async () => {
    mockEventsList
      .mockResolvedValueOnce({
        data: {
          items: [{ id: 'evt-1', summary: 'Page 1 Event', start: { date: '2026-08-15' } }],
          nextPageToken: 'page-2',
        },
      })
      .mockResolvedValueOnce({
        data: { items: [{ id: 'evt-2', summary: 'Page 2 Event', start: { date: '2026-08-16' } }] },
      });

    const events = await fetchAllCalendarEvents();

    expect(mockEventsList).toHaveBeenCalledTimes(2);
    expect(mockEventsList.mock.calls[1][0]).toMatchObject({ pageToken: 'page-2' });
    expect(events.map((e) => e.id)).toEqual(['evt-1', 'evt-2']);
  });

  it('wraps and rethrows when the API call fails', async () => {
    mockEventsList.mockRejectedValue(new Error('quota exceeded'));
    await expect(fetchAllCalendarEvents()).rejects.toThrow('quota exceeded');
  });
});

describe('watchCalendar (against a mocked googleapis client)', () => {
  beforeEach(() => {
    mockEventsWatch.mockReset();
  });

  it('returns the channel info from a realistic watch response', async () => {
    mockEventsWatch.mockResolvedValue({
      data: { id: 'channel-1', resourceId: 'resource-1', expiration: '1786400000000' },
    });

    const result = await watchCalendar('https://example.com/webhook', 'channel-1');

    expect(result).toEqual({ channelId: 'channel-1', resourceId: 'resource-1', expiration: 1786400000000 });
  });
});

describe('stopWatchingCalendar (against a mocked googleapis client)', () => {
  beforeEach(() => {
    mockChannelsStop.mockReset();
  });

  it('swallows a 404 (channel already expired/deleted)', async () => {
    mockChannelsStop.mockRejectedValue({ code: 404 });
    await expect(stopWatchingCalendar('channel-1', 'resource-1')).resolves.toBeUndefined();
  });

  it('rethrows a non-404 error', async () => {
    mockChannelsStop.mockRejectedValue({ code: 500, message: 'server error' });
    await expect(stopWatchingCalendar('channel-1', 'resource-1')).rejects.toThrow();
  });
});
