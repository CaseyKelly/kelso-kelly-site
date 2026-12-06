import { describe, it, expect, vi, beforeEach } from 'vitest';
import { checkWebhookDelivery } from './webhook-delivery';
import { recordWebhookActivity } from './db';
import { webhookChannels } from './webhook-channels';
import { channelToken } from './webhook-token';

vi.mock('./db', () => ({
  recordWebhookActivity: vi.fn(),
}));
vi.mock('./webhook-channels', () => ({
  webhookChannels: { verify: vi.fn() },
}));

const mockedVerify = vi.mocked(webhookChannels.verify);
const mockedRecord = vi.mocked(recordWebhookActivity);

function delivery(headers: Record<string, string>): Request {
  return new Request('http://localhost/api/webhook-drive', {
    method: 'POST',
    headers: { 'x-goog-channel-id': 'channel-1', 'x-goog-resource-id': 'resource-1', ...headers },
  });
}

beforeEach(() => {
  vi.stubEnv('GOOGLE_PRIVATE_KEY', 'test-private-key');
  mockedVerify.mockReset().mockResolvedValue(true);
  mockedRecord.mockReset().mockResolvedValue(undefined);
});

describe('checkWebhookDelivery', () => {
  it('verifies a change notification against the live channels of the given target', async () => {
    const request = delivery({ 'x-goog-resource-state': 'update' });
    await checkWebhookDelivery(request, 'webhook-drive', 'photos');
    expect(mockedVerify).toHaveBeenCalledWith(request.headers, 'photos');
  });

  it('records a verified notification', async () => {
    const result = await checkWebhookDelivery(
      delivery({ 'x-goog-resource-state': 'update' }),
      'webhook-drive-videos',
      'videos'
    );
    expect(result).toBe('verified');
    expect(mockedRecord).toHaveBeenCalledExactlyOnceWith('webhook-drive-videos', 'notification');
  });

  it('rejects and records a notification from an unknown channel', async () => {
    mockedVerify.mockResolvedValue(false);
    const result = await checkWebhookDelivery(
      delivery({ 'x-goog-resource-state': 'exists' }),
      'webhook-calendar',
      'calendar'
    );
    expect(result).toBe('rejected');
    expect(mockedRecord).toHaveBeenCalledExactlyOnceWith('webhook-calendar', 'rejected');
  });

  it("records a handshake carrying the channel's token, without a channel lookup", async () => {
    // Google sends the handshake before the new channel is stored, so it must not depend on verify()
    mockedVerify.mockResolvedValue(false);
    const result = await checkWebhookDelivery(
      delivery({ 'x-goog-resource-state': 'sync', 'x-goog-channel-token': channelToken('channel-1') }),
      'webhook-drive',
      'photos'
    );
    expect(result).toBe('handshake');
    expect(mockedVerify).not.toHaveBeenCalled();
    expect(mockedRecord).toHaveBeenCalledExactlyOnceWith('webhook-drive', 'handshake');
  });

  it('rejects a handshake with a missing, forged or other channel token', async () => {
    for (const token of [undefined, 'forged', channelToken('another-channel')]) {
      mockedRecord.mockClear();
      const headers: Record<string, string> = { 'x-goog-resource-state': 'sync' };
      if (token) headers['x-goog-channel-token'] = token;

      const result = await checkWebhookDelivery(delivery(headers), 'webhook-drive', 'photos');

      expect(result).toBe('rejected');
      expect(mockedRecord).toHaveBeenCalledExactlyOnceWith('webhook-drive', 'rejected');
    }
  });
});
