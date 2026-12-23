/** A push receiver's route, named by its path under /api */
export type WebhookEndpoint = 'webhook-calendar' | 'webhook-drive' | 'webhook-drive-videos';

/** What a receiver saw: a handshake, a verified push notification, or a message it refused */
export type WebhookActivityKind = 'handshake' | 'notification' | 'rejected';

/** A webhook_activity row */
export interface DbWebhookActivity {
  endpoint: WebhookEndpoint;
  last_handshake_at: Date | null;
  last_notification_at: Date | null;
  notification_count: number;
  last_rejected_at: Date | null;
  rejected_count: number;
}
