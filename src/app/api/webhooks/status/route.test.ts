import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';
import { getWebhookActivity } from '@/lib/db';
import { webhookChannels, type ChannelStatus } from '@/lib/webhook-channels';

vi.mock('@/lib/db', () => ({
  getWebhookActivity: vi.fn(),
}));
vi.mock('@/lib/webhook-channels', () => ({
  webhookChannels: { status: vi.fn() },
}));

const mockedStatus = vi.mocked(webhookChannels.status);
const mockedGetActivity = vi.mocked(getWebhookActivity);

function makeRequest(headers: Record<string, string> = {}) {
  return new NextRequest('http://localhost/api/webhooks/status', { headers });
}

function channel(overrides: Partial<ChannelStatus>): ChannelStatus {
  return {
    channelId: 'c1',
    kind: 'drive',
    resourceId: 'r1',
    resourceKey: 'photos-folder',
    endpoint: 'https://example.test/api/webhook-drive',
    expiration: Date.now() + 20 * 3600_000,
    target: 'photos',
    health: 'active',
    ...overrides,
  };
}

beforeEach(() => {
  mockedStatus.mockReset();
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

  it('reports each channel and summarises health, duplicates and missing targets', async () => {
    mockedStatus.mockResolvedValue({
      channels: [
        channel({ channelId: 'photos-1' }),
        channel({ channelId: 'photos-2', health: 'expiring_soon' }),
        channel({
          channelId: 'legacy',
          kind: 'calendar',
          resourceKey: null,
          target: null,
          health: 'expired',
          expiration: Date.now() - 1000,
        }),
      ],
      missingTargets: ['videos'],
      duplicatedTargets: { photos: 2 },
    });

    const response = await GET(makeRequest({ authorization: 'Bearer super-secret' }));
    const json = await response.json();

    expect(response.status).toBe(200);
    const byId = Object.fromEntries(json.webhooks.map((w: { channel_id: string }) => [w.channel_id, w]));
    expect(byId['photos-1']).toMatchObject({ target: 'photos', status: 'active', needs_renewal: false });
    expect(byId['photos-2']).toMatchObject({ status: 'expiring_soon', needs_renewal: true });
    expect(byId['legacy']).toMatchObject({ target: null, status: 'expired', time_until_expiration: 'expired' });
    expect(json.summary).toEqual({
      total: 3,
      active: 1,
      expiring_soon: 1,
      expired: 1,
      has_duplicates: true,
      duplicates_by_target: { photos: 2 },
      missing_targets: ['videos'],
    });
  });

  it('reports no duplicates as null', async () => {
    mockedStatus.mockResolvedValue({ channels: [channel({})], missingTargets: [], duplicatedTargets: {} });
    const json = await (await GET(makeRequest({ authorization: 'Bearer super-secret' }))).json();
    expect(json.summary.has_duplicates).toBe(false);
    expect(json.summary.duplicates_by_target).toBeNull();
  });

  it('formats multi-day time-until-expiration as "Xd Yh"', async () => {
    const now = Date.now();
    vi.useFakeTimers();
    vi.setSystemTime(now);
    try {
      mockedStatus.mockResolvedValue({
        channels: [channel({ expiration: now + 50 * 3600_000 })],
        missingTargets: [],
        duplicatedTargets: {},
      });
      const json = await (await GET(makeRequest({ authorization: 'Bearer super-secret' }))).json();
      expect(json.webhooks[0].time_until_expiration).toBe('2d 2h');
    } finally {
      vi.useRealTimers();
    }
  });

  it('includes per-endpoint webhook activity', async () => {
    mockedStatus.mockResolvedValue({ channels: [], missingTargets: [], duplicatedTargets: {} });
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

  it('returns 500 when the status lookup throws', async () => {
    mockedStatus.mockRejectedValue(new Error('db down'));
    const response = await GET(makeRequest({ authorization: 'Bearer super-secret' }));
    expect(response.status).toBe(500);
  });
});
