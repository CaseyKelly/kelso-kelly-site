import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from './route';
import { webhookChannels } from '@/lib/webhook-channels';

vi.mock('@/lib/webhook-channels', () => ({
  webhookChannels: { reconcile: vi.fn() },
}));

const mockedInit = vi.mocked(webhookChannels.reconcile);

function makeRequest(headers: Record<string, string> = {}) {
  return new NextRequest('http://localhost/api/webhooks/setup', { method: 'POST', headers });
}

beforeEach(() => {
  mockedInit.mockReset();
  process.env.WEBHOOK_SETUP_SECRET = 'super-secret';
  delete process.env.REVALIDATE_SECRET;
});

describe('GET /api/webhooks/setup', () => {
  it('returns setup instructions with no auth required', async () => {
    const response = await GET(makeRequest());
    const json = await response.json();
    expect(response.status).toBe(200);
    expect(json.endpoint).toBe('/api/webhooks/setup');
  });
});

describe('POST /api/webhooks/setup', () => {
  it('runs with a matching WEBHOOK_SETUP_SECRET bearer token', async () => {
    mockedInit.mockResolvedValue({ ok: true, renewed: [], created: [], retired: [], failed: [] });
    const response = await POST(makeRequest({ authorization: 'Bearer super-secret' }));
    expect(response.status).toBe(200);
    expect(mockedInit).toHaveBeenCalled();
  });

  it('rejects an incorrect bearer token', async () => {
    const response = await POST(makeRequest({ authorization: 'Bearer wrong' }));
    expect(response.status).toBe(401);
    expect(mockedInit).not.toHaveBeenCalled();
  });

  it('does not fall back to REVALIDATE_SECRET when WEBHOOK_SETUP_SECRET is unset', async () => {
    delete process.env.WEBHOOK_SETUP_SECRET;
    process.env.REVALIDATE_SECRET = 'other-secret';
    const response = await POST(makeRequest({ authorization: 'Bearer other-secret' }));
    expect(response.status).toBe(401);
    expect(mockedInit).not.toHaveBeenCalled();
  });

  it('reports success:false when reconcile reports failures', async () => {
    mockedInit.mockResolvedValue({
      ok: false,
      renewed: [],
      created: [],
      retired: [],
      failed: [{ target: 'calendar' as const, reason: 'boom' }],
    });
    const response = await POST(makeRequest({ authorization: 'Bearer super-secret' }));
    const json = await response.json();
    expect(json.success).toBe(false);
    expect(json.message).toContain('1 webhook channel(s) failed');
  });

  it('returns 500 when reconcile throws', async () => {
    mockedInit.mockRejectedValue(new Error('unexpected'));
    const response = await POST(makeRequest({ authorization: 'Bearer super-secret' }));
    expect(response.status).toBe(500);
  });
});
