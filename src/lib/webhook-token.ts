import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * The secret `token` we give Google when creating a push channel. Google
 * echoes it back in the X-Goog-Channel-Token header on every message for that
 * channel, including the `sync` handshake.
 *
 * The handshake can't be checked against `webhook_channels` like other
 * notifications: Google sends it while watch() is still running, before the
 * channel's row is saved. So receivers check this token instead, and only a
 * channel we created can have its handshake recorded.
 *
 * The token is an HMAC of the channel ID, keyed by GOOGLE_PRIVATE_KEY. Nothing
 * extra has to be stored, and that key is already set everywhere channels are
 * created or notifications are received.
 */
export function channelToken(channelId: string): string {
  const key = process.env.GOOGLE_PRIVATE_KEY;
  if (!key) {
    throw new Error('GOOGLE_PRIVATE_KEY not configured');
  }
  return createHmac('sha256', key).update(`webhook-channel-token:${channelId}`).digest('hex');
}

/** Whether `token` is the one we gave Google for `channelId`. False when either is missing. */
export function isValidChannelToken(channelId: string | null, token: string | null): boolean {
  if (!channelId || !token || !process.env.GOOGLE_PRIVATE_KEY) return false;
  const expected = Buffer.from(channelToken(channelId));
  const actual = Buffer.from(token);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
