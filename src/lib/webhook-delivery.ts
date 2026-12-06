import { isKnownWebhookChannel, recordWebhookActivity, type DbWebhookChannel, type WebhookEndpoint } from './db';

/**
 * How a receiver should treat a Google push delivery:
 * - 'handshake': the `sync` message Google sends when a channel is created. Acknowledge it with a 200.
 * - 'rejected': a change notification whose channel we didn't create. Answer 403.
 * - 'verified': a change notification for one of our channels. Act on it.
 */
export type WebhookDelivery = 'handshake' | 'rejected' | 'verified';

/**
 * Verify a push delivery against the stored channels and record it in
 * webhook_activity. Shared by every Google webhook receiver.
 *
 * Webhook URLs are public, so only deliveries whose X-Goog-Channel-ID +
 * X-Goog-Resource-ID pair matches a stored channel count as Google's. A `sync`
 * handshake is always acknowledged, but recorded only when its channel
 * checks out, so a forged one can't make a dead channel look confirmed.
 * (If Google's handshake ever beats our own DB write for a new channel, that
 * one handshake goes unrecorded; nothing else is affected.)
 */
export async function checkWebhookDelivery(
  request: Request,
  endpoint: WebhookEndpoint,
  resourceType: DbWebhookChannel['resource_type']
): Promise<WebhookDelivery> {
  const resourceState = request.headers.get('x-goog-resource-state');
  const channelId = request.headers.get('x-goog-channel-id');
  const resourceId = request.headers.get('x-goog-resource-id');

  const isKnown = Boolean(
    channelId && resourceId && (await isKnownWebhookChannel(channelId, resourceId, resourceType))
  );

  if (resourceState === 'sync') {
    if (isKnown) {
      await recordWebhookActivity(endpoint, 'handshake');
    }
    return 'handshake';
  }

  if (!isKnown) {
    console.warn(`${endpoint} rejected: unknown channel`, { channelId, resourceId });
    await recordWebhookActivity(endpoint, 'rejected');
    return 'rejected';
  }

  await recordWebhookActivity(endpoint, 'notification');
  return 'verified';
}
