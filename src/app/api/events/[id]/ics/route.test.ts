import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';
import { getEventById, type DbEvent } from '@/lib/db';

vi.mock('@/lib/db', () => ({
  getEventById: vi.fn(),
}));

const mocked = vi.mocked(getEventById);

const event: DbEvent = {
  id: 7,
  google_event_id: 'gcal-7',
  title: 'Summer Concert Series',
  date: '2026-07-04',
  time: '6:30 PM',
  venue: 'Old Town Square',
  address: 'Old Town Square, Fort Collins, CO',
  description: null,
  ticket_url: null,
  created_at: new Date('2026-05-01T00:00:00Z'),
  updated_at: new Date('2026-05-02T00:00:00Z'),
};

const call = (id: string): Promise<Response> =>
  GET(new NextRequest(`http://localhost/api/events/${id}/ics`), { params: Promise.resolve({ id }) });

beforeEach(() => {
  mocked.mockReset();
});

describe('GET /api/events/:id/ics', () => {
  it('downloads the show as an iCalendar file', async () => {
    mocked.mockResolvedValue(event);

    const response = await call('7');

    expect(mocked).toHaveBeenCalledWith(7);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/calendar; charset=utf-8');
    expect(response.headers.get('content-disposition')).toBe(
      'attachment; filename="summer-concert-series-2026-07-04.ics"'
    );
    const body = await response.text();
    expect(body).toContain('SUMMARY:Summer Concert Series');
    expect(body).toContain('DTSTART:20260705T003000Z');
    expect(body).toContain('DTSTAMP:20260502T000000Z');
  });

  it('rejects a non-numeric id without querying', async () => {
    const response = await call('abc');
    expect(response.status).toBe(400);
    expect(mocked).not.toHaveBeenCalled();
  });

  it('returns 404 for an unknown show', async () => {
    mocked.mockResolvedValue(null);
    expect((await call('999')).status).toBe(404);
  });

  it('returns 500 when the database fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mocked.mockRejectedValue(new Error('db down'));
    expect((await call('7')).status).toBe(500);
  });
});
