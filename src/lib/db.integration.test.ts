import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  sql,
  getUpcomingEvents,
  getPastEvents,
  recordWebhookActivity,
  getWebhookActivity,
  incrementContactRateLimit,
  getEventById,
} from './db';
import { upsertShow } from './content-sync/store';
import { toDateKey } from './event-links';

const TABLES = [
  'events',
  'photos',
  'videos',
  'sync_log',
  'webhook_channels',
  'youtube_uploads',
  'contact_rate_limits',
  'webhook_activity',
];

beforeEach(async () => {
  await sql.query(`TRUNCATE ${TABLES.join(', ')} RESTART IDENTITY CASCADE`, []);
});

describe('date-boundary event queries', () => {
  beforeEach(async () => {
    await upsertShow({ key: 'past-1', title: 'Past Show', date: '2020-01-01', time: '7:00 PM' });
    await upsertShow({ key: 'future-1', title: 'Future Show', date: '2099-01-01', time: '7:00 PM' });
  });

  it('getUpcomingEvents only returns events on/after today', async () => {
    const upcoming = await getUpcomingEvents();
    expect(upcoming.map((e) => e.google_event_id)).toEqual(['future-1']);
  });

  it('getPastEvents only returns events before today, most recent first, respecting the limit', async () => {
    await upsertShow({ key: 'past-2', title: 'Older Show', date: '2019-01-01', time: '7:00 PM' });
    const past = await getPastEvents(1);
    expect(past.map((e) => e.google_event_id)).toEqual(['past-1']);
  });

  it('keeps a show upcoming until midnight Mountain Time, after the UTC date has rolled over', async () => {
    // 7 PM MDT on June 1 is already June 2 in UTC.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2020-06-02T01:00:00Z') });
    try {
      await upsertEvent({ google_event_id: 'tonight', title: 'Tonight', date: '2020-06-01', time: '8:00 PM' });

      const upcoming = await getUpcomingEvents();
      expect(upcoming.map((e) => e.google_event_id)).toEqual(['tonight', 'future-1']);

      const past = await getPastEvents();
      expect(past.map((e) => e.google_event_id)).toEqual(['past-1']);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('recordWebhookActivity', () => {
  it('creates a row on first delivery and only stamps the matching kind', async () => {
    await recordWebhookActivity('webhook-calendar', 'handshake');

    const [row] = await getWebhookActivity();
    expect(row.endpoint).toBe('webhook-calendar');
    expect(row.last_handshake_at).not.toBeNull();
    expect(row.last_notification_at).toBeNull();
    expect(row.last_rejected_at).toBeNull();
    expect(row.notification_count).toBe(0);
    expect(row.rejected_count).toBe(0);
  });

  it('counts notifications and rejections and keeps earlier timestamps', async () => {
    await recordWebhookActivity('webhook-drive', 'handshake');
    await recordWebhookActivity('webhook-drive', 'notification');
    await recordWebhookActivity('webhook-drive', 'notification');
    await recordWebhookActivity('webhook-drive', 'rejected');

    const [row] = await getWebhookActivity();
    expect(row.last_handshake_at).not.toBeNull();
    expect(row.last_notification_at).not.toBeNull();
    expect(row.last_rejected_at).not.toBeNull();
    expect(row.notification_count).toBe(2);
    expect(row.rejected_count).toBe(1);
  });

  it('keeps one row per endpoint', async () => {
    await recordWebhookActivity('webhook-drive', 'notification');
    await recordWebhookActivity('webhook-drive-videos', 'notification');

    const rows = await getWebhookActivity();
    expect(rows.map((r) => r.endpoint)).toEqual(['webhook-drive', 'webhook-drive-videos']);
  });
});

describe('incrementContactRateLimit', () => {
  it('starts a window at 1 and counts up within it', async () => {
    const first = await incrementContactRateLimit('203.0.113.1', 3600);
    expect(first.count).toBe(1);
    expect(first.retryAfterSeconds).toBeGreaterThan(3590);
    expect(first.retryAfterSeconds).toBeLessThanOrEqual(3600);

    const second = await incrementContactRateLimit('203.0.113.1', 3600);
    expect(second.count).toBe(2);
  });

  it('counts each IP separately', async () => {
    await incrementContactRateLimit('203.0.113.1', 3600);
    await incrementContactRateLimit('203.0.113.1', 3600);
    const other = await incrementContactRateLimit('203.0.113.2', 3600);
    expect(other.count).toBe(1);
  });

  it('resets the count once the window has expired', async () => {
    await incrementContactRateLimit('203.0.113.1', 3600);
    await incrementContactRateLimit('203.0.113.1', 3600);
    await sql`UPDATE contact_rate_limits SET window_start = NOW() - INTERVAL '2 hours' WHERE ip = '203.0.113.1'`;

    const afterReset = await incrementContactRateLimit('203.0.113.1', 3600);
    expect(afterReset.count).toBe(1);
    expect(afterReset.retryAfterSeconds).toBeGreaterThan(3590);
  });

  it('counts concurrent requests atomically', async () => {
    const results = await Promise.all(Array.from({ length: 10 }, () => incrementContactRateLimit('203.0.113.3', 3600)));
    expect(results.map((r) => r.count).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });
});

describe('getEventById', () => {
  it('returns the event, or null for an unknown id', async () => {
    await upsertShow({
      key: 'evt-by-id',
      title: 'Live at The Aggie',
      date: '2026-08-15',
      time: '7:00 PM',
    });

    const [event] = await sql`SELECT id FROM events`;

    const found = await getEventById(event.id);
    expect(found).toMatchObject({ id: event.id, title: 'Live at The Aggie', time: '7:00 PM' });
    // Whatever type the driver hands back for a DATE, it maps to the right calendar day.
    expect(toDateKey(found!.date)).toBe('2026-08-15');
    expect(await getEventById(event.id + 1000)).toBeNull();
  });
});
