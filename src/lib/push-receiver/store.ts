import { sql } from '@/lib/db';
import type { DbWebhookActivity, WebhookActivityKind, WebhookEndpoint } from './types';

/**
 * Record one message against the endpoint it arrived at. Never throws: it only
 * feeds monitoring, so a DB hiccup here must not fail the receiver.
 */
export async function recordActivity(endpoint: WebhookEndpoint, kind: WebhookActivityKind): Promise<void> {
  const isHandshake = kind === 'handshake';
  const isNotification = kind === 'notification';
  const isRejected = kind === 'rejected';

  try {
    await sql`
      INSERT INTO webhook_activity (
        endpoint, last_handshake_at, last_notification_at, notification_count, last_rejected_at, rejected_count
      )
      VALUES (
        ${endpoint},
        CASE WHEN ${isHandshake} THEN NOW() END,
        CASE WHEN ${isNotification} THEN NOW() END,
        CASE WHEN ${isNotification} THEN 1 ELSE 0 END,
        CASE WHEN ${isRejected} THEN NOW() END,
        CASE WHEN ${isRejected} THEN 1 ELSE 0 END
      )
      ON CONFLICT (endpoint) DO UPDATE SET
        last_handshake_at = COALESCE(EXCLUDED.last_handshake_at, webhook_activity.last_handshake_at),
        last_notification_at = COALESCE(EXCLUDED.last_notification_at, webhook_activity.last_notification_at),
        notification_count = webhook_activity.notification_count + EXCLUDED.notification_count,
        last_rejected_at = COALESCE(EXCLUDED.last_rejected_at, webhook_activity.last_rejected_at),
        rejected_count = webhook_activity.rejected_count + EXCLUDED.rejected_count
    `;
  } catch (error) {
    console.warn(`Could not record ${kind} for ${endpoint}:`, error);
  }
}

export async function listActivity(): Promise<DbWebhookActivity[]> {
  const result = await sql`
    SELECT * FROM webhook_activity
    ORDER BY endpoint ASC
  `;
  return result as DbWebhookActivity[];
}
