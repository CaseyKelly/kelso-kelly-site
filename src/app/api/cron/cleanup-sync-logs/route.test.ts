import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';
import { cleanupOldSyncLogs } from '@/lib/db';
import { reportError } from '@/lib/report-error';

vi.mock('@/lib/db', () => ({
  cleanupOldSyncLogs: vi.fn(),
}));
vi.mock('@/lib/report-error', () => ({
  reportError: vi.fn(),
}));
vi.mock('@sentry/nextjs', () => ({
  withMonitor: vi.fn((_slug: string, callback: () => unknown) => callback()),
  flush: vi.fn().mockResolvedValue(true),
}));

const mockedCleanup = vi.mocked(cleanupOldSyncLogs);

function makeRequest(headers: Record<string, string> = { authorization: 'Bearer super-secret' }) {
  return new NextRequest('http://localhost/api/cron/cleanup-sync-logs', { headers });
}

beforeEach(() => {
  mockedCleanup.mockReset();
  process.env.CRON_SECRET = 'super-secret';
});

describe('GET /api/cron/cleanup-sync-logs', () => {
  it('rejects a request without the CRON_SECRET bearer token', async () => {
    const response = await GET(makeRequest({}));
    expect(response.status).toBe(401);
    expect(mockedCleanup).not.toHaveBeenCalled();
  });

  it('deletes sync logs older than 30 days', async () => {
    mockedCleanup.mockResolvedValue(7);
    const response = await GET(makeRequest());
    const json = await response.json();
    expect(mockedCleanup).toHaveBeenCalledWith(30);
    expect(json).toEqual({ success: true, syncLogsDeleted: 7 });
  });

  it('returns 500 when the cleanup throws', async () => {
    mockedCleanup.mockRejectedValue(new Error('db down'));
    const response = await GET(makeRequest());
    expect(response.status).toBe(500);
    expect(reportError).toHaveBeenCalledWith(expect.objectContaining({ message: 'db down' }), {
      area: 'cleanup-sync-logs',
    });
  });
});
