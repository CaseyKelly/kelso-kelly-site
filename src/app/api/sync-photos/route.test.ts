import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST, maxDuration } from './route';
import { contentSync, type SyncResult } from '@/lib/content-sync';
import { emptyCounts } from '@/lib/content-sync/run';

vi.mock('@/lib/content-sync', () => ({
  contentSync: { run: vi.fn() },
}));

const mockedSync = vi.mocked(contentSync.run);

const synced: SyncResult = { success: true, outcome: 'synced', message: 'ok', details: emptyCounts() };
const failed = (message: string): SyncResult => ({
  success: false,
  outcome: 'failed',
  message,
  details: emptyCounts(),
});

function makeRequest(headers: Record<string, string> = { authorization: 'Bearer super-secret' }) {
  return new NextRequest('http://localhost/api/sync-photos', { headers });
}

beforeEach(() => {
  mockedSync.mockReset();
  process.env.CRON_SECRET = 'super-secret';
});

describe('GET /api/sync-photos', () => {
  it('gives the run a time budget that fits maxDuration', async () => {
    mockedSync.mockResolvedValue(synced);
    await GET(makeRequest());
    expect(mockedSync).toHaveBeenCalledExactlyOnceWith('photos', { trigger: 'manual', budgetMs: 270_000 });
    expect(270_000).toBeLessThan(maxDuration * 1000);
  });

  it('rejects an incorrect CRON_SECRET bearer token', async () => {
    const response = await GET(makeRequest({ authorization: 'Bearer wrong' }));
    expect(response.status).toBe(401);
    expect(mockedSync).not.toHaveBeenCalled();
  });

  it('runs the sync and returns 500 when it reports failure (e.g. real errors, not HEIC skips)', async () => {
    mockedSync.mockResolvedValue(failed('Photo sync complete - Errors: 2'));
    const response = await GET(makeRequest());
    expect(response.status).toBe(500);
  });
});

describe('POST /api/sync-photos', () => {
  it.each([
    ['', false],
    ['?release-held-removals=true', true],
  ])('with query "%s", releases held removals: %s', async (query, releaseHeldRemovals) => {
    mockedSync.mockResolvedValue(synced);
    await POST(
      new NextRequest(`http://localhost/api/sync-photos${query}`, {
        method: 'POST',
        headers: { authorization: 'Bearer super-secret' },
      })
    );
    expect(mockedSync).toHaveBeenCalledExactlyOnceWith('photos', {
      trigger: 'manual',
      budgetMs: 270_000,
      releaseHeldRemovals,
    });
  });

  it('rejects an incorrect CRON_SECRET bearer token', async () => {
    const response = await POST(makeRequest({ authorization: 'Bearer wrong' }));
    expect(response.status).toBe(401);
    expect(mockedSync).not.toHaveBeenCalled();
  });

  it('runs the sync and returns 200 on success', async () => {
    mockedSync.mockResolvedValue(synced);
    const response = await POST(makeRequest());
    expect(response.status).toBe(200);
    expect(mockedSync).toHaveBeenCalled();
  });
});
