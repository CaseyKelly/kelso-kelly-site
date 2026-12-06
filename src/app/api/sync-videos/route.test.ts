import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from './route';
import { syncVideos } from '@/lib/sync';

vi.mock('@/lib/sync', () => ({
  syncVideos: vi.fn(),
}));

const mockedSync = vi.mocked(syncVideos);

beforeEach(() => {
  mockedSync.mockReset();
  mockedSync.mockResolvedValue({ success: true, message: 'ok' });
  delete process.env.CRON_SECRET;
});

describe('POST /api/sync-videos', () => {
  it('passes force=true through when the query param is set', async () => {
    const request = new NextRequest('http://localhost/api/sync-videos?force=true', { method: 'POST' });
    await POST(request);
    expect(mockedSync).toHaveBeenCalledWith({ force: true });
  });

  it('defaults to force=false when the query param is absent', async () => {
    const request = new NextRequest('http://localhost/api/sync-videos', { method: 'POST' });
    await POST(request);
    expect(mockedSync).toHaveBeenCalledWith({ force: false });
  });

  it('rejects an incorrect CRON_SECRET bearer token, even with force=true', async () => {
    process.env.CRON_SECRET = 'super-secret';
    const request = new NextRequest('http://localhost/api/sync-videos?force=true', {
      method: 'POST',
      headers: { authorization: 'Bearer wrong' },
    });
    const response = await POST(request);
    expect(response.status).toBe(401);
    expect(mockedSync).not.toHaveBeenCalled();
  });
});

describe('GET /api/sync-videos', () => {
  it('ignores the force query param (only POST supports it) and records a manual trigger', async () => {
    const request = new NextRequest('http://localhost/api/sync-videos?force=true');
    await GET(request);
    expect(mockedSync).toHaveBeenCalledWith({ trigger: 'manual' });
  });

  it('records a cron trigger for a Vercel Cron request', async () => {
    const request = new NextRequest('http://localhost/api/sync-videos', {
      headers: { 'user-agent': 'vercel-cron/1.0' },
    });
    await GET(request);
    expect(mockedSync).toHaveBeenCalledWith({ trigger: 'cron' });
  });

  it('rejects an incorrect CRON_SECRET bearer token', async () => {
    process.env.CRON_SECRET = 'super-secret';
    const request = new NextRequest('http://localhost/api/sync-videos', {
      headers: { authorization: 'Bearer wrong' },
    });
    const response = await GET(request);
    expect(response.status).toBe(401);
    expect(mockedSync).not.toHaveBeenCalled();
  });
});
