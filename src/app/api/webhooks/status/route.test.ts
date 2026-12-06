import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';
import { getWebhookActivity, getWebhookChannels } from '@/lib/db';

vi.mock('@/lib/db', () => ({
  getWebhookChannels: vi.fn(),
  getWebhookActivity: vi.fn(),
}));

const mockedGetChannels = vi.mocked(getWebhookChannels);
const mockedGetActivity = vi.mocked(getWebhookActivity);

function makeRequest(headers: Record<string, string> = {}) {
  return new NextRequest('http://localhost/api/webhooks/status', { headers });
}

beforeEach(() => {
  mockedGetChannels.mockReset();
  mockedGetActivity.mockReset().mockResolvedValue([]);
  process.env.WEBHOOK_SETUP_SECRET = 'super-secret';
});

describe('GET /api/webhooks/status', () => {
  it('always rejects when WEBHOOK_SETUP_SECRET is not configured', async () => {
    delete process.env.WEBHOOK_SETUP_SECRET;
    const response = await GET(makeRequest());
    expect(response.status).toBe(401);
  });

  it('rejects a mismatched bearer token', async () => {
    const response = await GET(makeRequest({ authorization: 'Bearer wrong' }));
    expect(response.status).toBe(401);
  });

  it('classifies channels as active, expiring_soon, and expired', async () => {
    const now = Date.now();
    mockedGetChannels.mockResolvedValue([
      { channel_id: 'active-1', resource_type: 'calendar', resource_id: 'r1', expiration: now + 48 * 60 * 60 * 1000 },
      { channel_id: 'soon-1', resource_type: 'drive', resource_id: 'r2', expiration: now + 2 * 60 * 60 * 1000 },
      { channel_id: 'expired-1', resource_type: 'drive', resource_id: 'r3', expiration: now - 1000 },
    ] as never);

    const response = await GET(makeRequest({ authorization: 'Bearer super-secret' }));
    const json = await response.json();

    expect(response.status).toBe(200);
    const byId = Object.fromEntries(json.webhooks.map((w: { channel_id: string }) => [w.channel_id, w]));
    expect(byId['active-1'].status).toBe('active');
    expect(byId['active-1'].needs_renewal).toBe(false);
    expect(byId['soon-1'].status).toBe('expiring_soon');
    expect(byId['soon-1'].needs_renewal).toBe(true);
    expect(byId['expired-1'].status).toBe('expired');
    expect(byId['expired-1'].time_until_expiration).toBe('expired');
    expect(json.summary).toMatchObject({ total: 3, active: 1, expiring_soon: 1, expired: 1 });
  });

  it('detects duplicate calendar channels', async () => {
    const now = Date.now();
    mockedGetChannels.mockResolvedValue([
      { channel_id: 'cal-1', resource_type: 'calendar', resource_id: 'r1', expiration: now + 60000 },
      { channel_id: 'cal-2', resource_type: 'calendar', resource_id: 'r2', expiration: now + 60000 },
    ] as never);

    const response = await GET(makeRequest({ authorization: 'Bearer super-secret' }));
    const json = await response.json();

    expect(json.summary.has_duplicates).toBe(true);
    expect(json.summary.duplicates_by_target).toEqual({ calendar: 2 });
  });

  it('does not report the photos and videos Drive channels as duplicates', async () => {
    const now = Date.now();
    mockedGetChannels.mockResolvedValue([
      { channel_id: 'cal-1', resource_type: 'calendar', resource_id: 'r1', expiration: now + 60000 },
      {
        channel_id: 'photos-1',
        resource_type: 'drive',
        resource_id: 'r2',
        folder_id: 'photos-folder',
        expiration: now + 60000,
      },
      {
        channel_id: 'videos-1',
        resource_type: 'drive',
        resource_id: 'r3',
        folder_id: 'videos-folder',
        expiration: now + 60000,
      },
    ] as never);

    const response = await GET(makeRequest({ authorization: 'Bearer super-secret' }));
    const json = await response.json();

    expect(json.summary.has_duplicates).toBe(false);
    expect(json.summary.duplicates_by_target).toBeNull();
  });

  it('detects two Drive channels watching the same folder', async () => {
    const now = Date.now();
    mockedGetChannels.mockResolvedValue([
      {
        channel_id: 'photos-1',
        resource_type: 'drive',
        resource_id: 'r1',
        folder_id: 'photos-folder',
        expiration: now + 60000,
      },
      {
        channel_id: 'photos-2',
        resource_type: 'drive',
        resource_id: 'r2',
        folder_id: 'photos-folder',
        expiration: now + 60000,
      },
      {
        channel_id: 'videos-1',
        resource_type: 'drive',
        resource_id: 'r3',
        folder_id: 'videos-folder',
        expiration: now + 60000,
      },
    ] as never);

    const response = await GET(makeRequest({ authorization: 'Bearer super-secret' }));
    const json = await response.json();

    expect(json.summary.has_duplicates).toBe(true);
    expect(json.summary.duplicates_by_target).toEqual({ 'drive:photos-folder': 2 });
  });

  it('uses the Drive renewal threshold (18h), not the calendar one, for Drive channels', async () => {
    const now = Date.now();
    vi.useFakeTimers();
    vi.setSystemTime(now);
    try {
      mockedGetChannels.mockResolvedValue([
        // A freshly created Drive channel lives 24h; at 20h left the 12-hourly cron would not renew it yet
        { channel_id: 'drive-fresh', resource_type: 'drive', resource_id: 'r1', expiration: now + 20 * 60 * 60 * 1000 },
        { channel_id: 'drive-due', resource_type: 'drive', resource_id: 'r2', expiration: now + 17 * 60 * 60 * 1000 },
        // Calendar channels renew below 24h left in the daily cron
        { channel_id: 'cal-due', resource_type: 'calendar', resource_id: 'r3', expiration: now + 20 * 60 * 60 * 1000 },
      ] as never);

      const response = await GET(makeRequest({ authorization: 'Bearer super-secret' }));
      const json = await response.json();

      const byId = Object.fromEntries(json.webhooks.map((w: { channel_id: string }) => [w.channel_id, w]));
      expect(byId['drive-fresh'].status).toBe('active');
      expect(byId['drive-due'].status).toBe('expiring_soon');
      expect(byId['cal-due'].status).toBe('expiring_soon');
    } finally {
      vi.useRealTimers();
    }
  });

  it('formats multi-day time-until-expiration as "Xd Yh"', async () => {
    const now = Date.now();
    vi.useFakeTimers();
    vi.setSystemTime(now);
    try {
      mockedGetChannels.mockResolvedValue([
        { channel_id: 'far-out', resource_type: 'calendar', resource_id: 'r1', expiration: now + 50 * 60 * 60 * 1000 },
      ] as never);

      const response = await GET(makeRequest({ authorization: 'Bearer super-secret' }));
      const json = await response.json();

      expect(json.webhooks[0].time_until_expiration).toBe('2d 2h');
    } finally {
      vi.useRealTimers();
    }
  });

  it('includes per-endpoint webhook activity', async () => {
    mockedGetChannels.mockResolvedValue([]);
    const activity = {
      endpoint: 'webhook-calendar',
      last_handshake_at: '2026-12-03T00:00:44.000Z',
      last_notification_at: '2026-12-05T18:30:00.000Z',
      notification_count: 4,
      last_rejected_at: null,
      rejected_count: 0,
    };
    mockedGetActivity.mockResolvedValue([activity] as never);

    const response = await GET(makeRequest({ authorization: 'Bearer super-secret' }));
    const json = await response.json();

    expect(json.activity).toEqual([activity]);
  });

  it('returns 500 when the DB lookup throws', async () => {
    mockedGetChannels.mockRejectedValue(new Error('db down'));
    const response = await GET(makeRequest({ authorization: 'Bearer super-secret' }));
    expect(response.status).toBe(500);
  });
});
