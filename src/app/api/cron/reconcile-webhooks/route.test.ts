import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';
import { webhookChannels, type ReconcileReport } from '@/lib/webhook-channels';
import { sendWebhookAlert } from '@/lib/notifications';
import { reportError } from '@/lib/report-error';

vi.mock('@/lib/webhook-channels', () => ({
  webhookChannels: { reconcile: vi.fn() },
}));
vi.mock('@/lib/report-error', () => ({
  reportError: vi.fn(),
}));
vi.mock('@/lib/notifications', () => ({
  sendWebhookAlert: vi.fn(),
}));

// Records each check-in's outcome the way Sentry would: 'ok' when the
// monitored callback resolves, 'error' when it rejects.
const { checkIns } = vi.hoisted(() => ({ checkIns: [] as { slug: string; status: string }[] }));
vi.mock('@sentry/nextjs', () => ({
  withMonitor: vi.fn((slug: string, callback: () => Promise<unknown>) =>
    callback().then(
      (r) => {
        checkIns.push({ slug, status: 'ok' });
        return r;
      },
      (e) => {
        checkIns.push({ slug, status: 'error' });
        throw e;
      }
    )
  ),
  flush: vi.fn().mockResolvedValue(true),
}));

const mockedReconcile = vi.mocked(webhookChannels.reconcile);
const mockedAlert = vi.mocked(sendWebhookAlert);
const mockedReportError = vi.mocked(reportError);

function report(overrides: Partial<ReconcileReport> = {}): ReconcileReport {
  const r = { ok: true, renewed: [], created: [], retired: [], failed: [], ...overrides };
  return { ...r, ok: r.failed.length === 0 };
}

function cronRequest(headers: Record<string, string> = { authorization: 'Bearer super-secret' }) {
  return new NextRequest('http://localhost/api/cron/reconcile-webhooks', {
    headers: { 'user-agent': 'vercel-cron/1.0', ...headers },
  });
}

beforeEach(() => {
  mockedReconcile.mockReset();
  mockedAlert.mockReset().mockResolvedValue(undefined);
  mockedReportError.mockReset();
  checkIns.length = 0;
  process.env.CRON_SECRET = 'super-secret';
});

describe('GET /api/cron/reconcile-webhooks', () => {
  it('rejects a request without the CRON_SECRET bearer token', async () => {
    const response = await GET(cronRequest({}));
    expect(response.status).toBe(401);
    expect(mockedReconcile).not.toHaveBeenCalled();
  });

  it('reports success and checks in ok when nothing failed, without alerting', async () => {
    mockedReconcile.mockResolvedValue(report({ renewed: [{ target: 'photos', from: 'a', to: 'b' }] }));

    const response = await GET(cronRequest());
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.message).toBe('Webhook channels: 1 renewed, 0 created, 0 retired, 0 failed');
    expect(mockedAlert).not.toHaveBeenCalled();
    expect(checkIns).toEqual([{ slug: 'reconcile-webhooks', status: 'ok' }]);
  });

  it('alerts and fails the check-in when a channel failed', async () => {
    mockedReconcile.mockResolvedValue(report({ failed: [{ target: 'calendar', reason: 'Google 500' }] }));

    const json = await (await GET(cronRequest())).json();

    expect(json.success).toBe(false);
    expect(mockedAlert).toHaveBeenCalledWith(expect.objectContaining({ type: 'renewal_failed' }));
    expect(checkIns).toEqual([{ slug: 'reconcile-webhooks', status: 'error' }]);
    expect(mockedReportError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ message: 'Webhook reconcile failed: Google 500' }),
      { area: 'reconcile-webhooks', tags: { target: 'calendar' }, extra: { channelId: undefined } }
    );
  });

  it('alerts about retired duplicates but still succeeds', async () => {
    mockedReconcile.mockResolvedValue(
      report({
        retired: [
          { channelId: 'dup', kind: 'drive', reason: 'duplicate' },
          { channelId: 'old', kind: 'calendar', reason: 'missing-key' },
        ],
      })
    );

    const json = await (await GET(cronRequest())).json();

    expect(json.success).toBe(true);
    expect(mockedAlert).toHaveBeenCalledTimes(1);
    expect(mockedAlert).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'duplicate_detected',
        details: { channels: [expect.objectContaining({ channelId: 'dup' })] },
      })
    );
  });

  it('returns 500 and alerts when reconcile throws', async () => {
    mockedReconcile.mockRejectedValue(new Error('db down'));

    const response = await GET(cronRequest());

    expect(response.status).toBe(500);
    expect(mockedAlert).toHaveBeenCalledWith(expect.objectContaining({ type: 'renewal_failed' }));
    expect(mockedReportError).toHaveBeenCalledWith(expect.objectContaining({ message: 'db down' }), {
      area: 'reconcile-webhooks',
    });
    expect(checkIns).toEqual([{ slug: 'reconcile-webhooks', status: 'error' }]);
  });
});
