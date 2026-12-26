import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sendWebhookAlert } from './notifications';
import { reportError } from './report-error';

const send = vi.hoisted(() => vi.fn());
vi.mock('resend', () => ({
  Resend: class {
    emails = { send };
  },
}));
vi.mock('./report-error', () => ({ reportError: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
  send.mockResolvedValue({ data: { id: 'email-1' }, error: null });
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('ALERT_EMAIL', 'owner@example.com');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('sendWebhookAlert', () => {
  it.each([
    ['sync_failed', '🔔 Content Sync Alert: SYNC FAILED'],
    ['removals_held', '🔔 Content Sync Alert: REMOVALS HELD'],
    ['push_failed', '🔔 Webhook Alert: PUSH FAILED'],
  ] as const)('emails a %s alert', async (type, subject) => {
    const sent = await sendWebhookAlert({
      type,
      message: 'What happened',
      details: { failures: ['Show 2: bad date'] },
    });

    expect(sent).toBe(true);
    expect(send).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ to: 'owner@example.com', subject, text: expect.stringContaining('Show 2: bad date') })
    );
  });

  it('links to this deployment', async () => {
    vi.stubEnv('SITE_URL', 'https://example.test/');
    await sendWebhookAlert({ type: 'sync_failed', message: 'What happened' });
    expect(send.mock.calls[0][0].text).toMatch(/\nhttps:\/\/example\.test$/);
  });

  it.each([
    ['returns an error', () => send.mockResolvedValue({ data: null, error: { name: 'rate_limit', message: 'Slow' } })],
    ['throws', () => send.mockRejectedValue(new Error('Network down'))],
  ])('returns false and reports to Sentry when Resend %s', async (_name, breakResend) => {
    breakResend();
    expect(await sendWebhookAlert({ type: 'sync_failed', message: 'What happened' })).toBe(false);
    expect(reportError).toHaveBeenCalledExactlyOnceWith(expect.any(Error), {
      area: 'alert-email',
      tags: { alert: 'sync_failed' },
    });
  });

  it('returns false without sending when ALERT_EMAIL is not set', async () => {
    vi.stubEnv('ALERT_EMAIL', '');
    expect(await sendWebhookAlert({ type: 'sync_failed', message: 'What happened' })).toBe(false);
    expect(send).not.toHaveBeenCalled();
  });

  it('does not send outside production', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    await sendWebhookAlert({ type: 'sync_failed', message: 'What happened' });
    expect(send).not.toHaveBeenCalled();
  });
});
