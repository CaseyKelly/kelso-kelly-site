import type { DbEvent } from '@/lib/db';
import { toShow, type Show } from './show';

/** A stored show for tests: 7:00 PM Mountain Time on Saturday, December 5, 2026, with no end time */
export function testShowRow(overrides: Partial<DbEvent> = {}): DbEvent {
  return {
    id: 42,
    google_event_id: 'gcal-abc',
    title: 'Live at The Whiskey Barrel',
    date: '2026-12-05',
    time: '7:00 PM',
    ends_at: null,
    venue: 'The Whiskey Barrel',
    address: '123 Main St, Fort Collins, CO',
    description: 'An intimate acoustic set.',
    ticket_url: 'https://example.com/tickets/1',
    created_at: new Date('2026-11-01T12:00:00Z'),
    updated_at: new Date('2026-11-30T12:00:00Z'),
    ...overrides,
  };
}

export const testShow = (overrides: Partial<DbEvent> = {}): Show => toShow(testShowRow(overrides));
