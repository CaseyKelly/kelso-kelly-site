import { describe, it, expect, vi, beforeEach } from 'vitest';
import { checkWebhookDelivery } from './webhook-delivery';
import { isKnownWebhookChannel, recordWebhookActivity } from './db';

vi.mock('./db', () => ({
  isKnownWebhookChannel: vi.fn(),
  recordWebhookActivity: vi.fn(),
}));

const mockedIsKnown = vi.mocked(isKnownWebhookChannel);
const mockedRecord = vi.mocked(recordWebhookActivity);

function delivery(headers: Record<string, string>): Request {
  return new Request('http://localhost/api/webhook-drive', {
    method: 'POST',
    headers: { 'x-goog-channel-id': 'channel-1', 'x-goog-resource-id': 'resource-1', ...headers },
  });
}

beforeEach(() => {
  mockedIsKnown.mockReset().mockResolvedValue(true);
  mockedRecord.mockReset().mockResolvedValue(undefined);
});

describe('checkWebhookDelivery', () => {
  it('verifies against the stored channel for the given resource type', async () => {
    await checkWebhookDelivery(delivery({ 'x-goog-resource-state': 'update' }), 'webhook-drive', 'drive');
    expect(mockedIsKnown).toHaveBeenCalledWith('channel-1', 'resource-1', 'drive');
  });

  it('records a handshake from a known channel', async () => {
    const result = await checkWebhookDelivery(delivery({ 'x-goog-resource-state': 'sync' }), 'webhook-drive', 'drive');
    expect(result).toBe('handshake');
    expect(mockedRecord).toHaveBeenCalledExactlyOnceWith('webhook-drive', 'handshake');
  });

  it('still acknowledges a handshake from an unknown channel but does not record it', async () => {
    mockedIsKnown.mockResolvedValue(false);
    const result = await checkWebhookDelivery(delivery({ 'x-goog-resource-state': 'sync' }), 'webhook-drive', 'drive');
    expect(result).toBe('handshake');
    expect(mockedRecord).not.toHaveBeenCalled();
  });

  it('rejects and records a notification from an unknown channel', async () => {
    mockedIsKnown.mockResolvedValue(false);
    const result = await checkWebhookDelivery(
      delivery({ 'x-goog-resource-state': 'update' }),
      'webhook-calendar',
      'calendar'
    );
    expect(result).toBe('rejected');
    expect(mockedRecord).toHaveBeenCalledExactlyOnceWith('webhook-calendar', 'rejected');
  });

  it('rejects a notification with no channel headers without querying channels', async () => {
    const request = new Request('http://localhost/api/webhook-drive', {
      method: 'POST',
      headers: { 'x-goog-resource-state': 'update' },
    });
    const result = await checkWebhookDelivery(request, 'webhook-drive', 'drive');
    expect(result).toBe('rejected');
    expect(mockedIsKnown).not.toHaveBeenCalled();
  });

  it('records a verified notification', async () => {
    const result = await checkWebhookDelivery(
      delivery({ 'x-goog-resource-state': 'update' }),
      'webhook-drive-videos',
      'drive'
    );
    expect(result).toBe('verified');
    expect(mockedRecord).toHaveBeenCalledExactlyOnceWith('webhook-drive-videos', 'notification');
  });
});
