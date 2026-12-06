import { recordWebhookActivity, type WebhookEndpoint } from './db';
import { webhookChannels, type TargetName } from './webhook-channels';
import { isValidChannelToken } from './webhook-token';

/**
 * How a receiver should treat a Google push delivery:
 * - 'handshake': the `sync` message Google sends when one of our channels is created. Acknowledge it with a 200.
 * - 'rejected': a delivery we can't trace to one of our channels. Answer 403.
 * - 'verified': a change notification for one of our channels. Act on it.
 */
export type WebhookDelivery = 'handshake' | 'rejected' | 'verified';

/**
 * Verify a push delivery and record it in webhook_activity. Shared by every
 * Google webhook receiver; webhook URLs are public, so this is what stops a
 * forged POST from triggering work or faking activity.
 *
 * Change notifications must come from a live channel of `target`
 * (webhookChannels.verify). The `sync` handshake can't be checked that way:
 * Google sends it while watch() is still running, before the channel is
 * stored. So it's verified by the channel token we gave Google instead
 * (see webhook-token.ts).
 */
export async function checkWebhookDelivery(
  request: Request,
  endpoint: WebhookEndpoint,
  target: TargetName
): Promise<WebhookDelivery> {
  const resourceState = request.headers.get('x-goog-resource-state');
  const channelId = request.headers.get('x-goog-channel-id');
  const resourceId = request.headers.get('x-goog-resource-id');

  if (resourceState === 'sync') {
    if (!isValidChannelToken(channelId, request.headers.get('x-goog-channel-token'))) {
      console.warn(`${endpoint} handshake rejected: invalid channel token`, { channelId });
      await recordWebhookActivity(endpoint, 'rejected');
      return 'rejected';
    }
    await recordWebhookActivity(endpoint, 'handshake');
    return 'handshake';
  }

  if (!(await webhookChannels.verify(request.headers, target))) {
    console.warn(`${endpoint} rejected: unknown channel`, { channelId, resourceId });
    await recordWebhookActivity(endpoint, 'rejected');
    return 'rejected';
  }

  await recordWebhookActivity(endpoint, 'notification');
  return 'verified';
}
