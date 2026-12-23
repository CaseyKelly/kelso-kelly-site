import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from './route';
import { contentSync, type SyncResult } from '@/lib/content-sync';
import { emptyCounts } from '@/lib/content-sync/run';

vi.mock('@/lib/content-sync', () => ({
  contentSync: { run: vi.fn() },
}));

const mockedSync = vi.mocked(contentSync.run);

const synced: SyncResult = { success: true, outcome: 'synced', message: 'ok', details: emptyCounts() };

beforeEach(() => {
  mockedSync.mockReset();
  mockedSync.mockResolvedValue(synced);
  process.env.CRON_SECRET = 'super-secret';
});

describe('POST /api/sync-videos', () => {
  it.each([
    ['', false],
    ['?release-held-removals=true', true],
  ])('with query "%s", releases held removals: %s', async (query, releaseHeldRemovals) => {
    mockedSync.mockResolvedValue(synced);
    await POST(
      new NextRequest(`http://localhost/api/sync-videos${query}`, {
        method: 'POST',
        headers: { authorization: 'Bearer super-secret' },
      })
    );
    expect(mockedSync).toHaveBeenCalledExactlyOnceWith('videos', {
      trigger: 'manual',
      releaseHeldRemovals,
    });
  });

  it('rejects an incorrect CRON_SECRET bearer token', async () => {
    const request = new NextRequest('http://localhost/api/sync-videos', {
      method: 'POST',
      headers: { authorization: 'Bearer wrong' },
    });
    const response = await POST(request);
    expect(response.status).toBe(401);
    expect(mockedSync).not.toHaveBeenCalled();
  });
});

describe('GET /api/sync-videos', () => {
  it('records a manual trigger for any other request', async () => {
    const request = new NextRequest('http://localhost/api/sync-videos', {
      headers: { authorization: 'Bearer super-secret' },
    });
    await GET(request);
    expect(mockedSync).toHaveBeenCalledWith('videos', { trigger: 'manual' });
  });

  it('records a cron trigger for a Vercel Cron request', async () => {
    const request = new NextRequest('http://localhost/api/sync-videos', {
      headers: { 'user-agent': 'vercel-cron/1.0', authorization: 'Bearer super-secret' },
    });
    await GET(request);
    expect(mockedSync).toHaveBeenCalledWith('videos', { trigger: 'cron' });
  });

  it('rejects an incorrect CRON_SECRET bearer token', async () => {
    const request = new NextRequest('http://localhost/api/sync-videos', {
      headers: { authorization: 'Bearer wrong' },
    });
    const response = await GET(request);
    expect(response.status).toBe(401);
    expect(mockedSync).not.toHaveBeenCalled();
  });
});
