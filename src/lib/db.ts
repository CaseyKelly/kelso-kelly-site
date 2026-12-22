import { neon, neonConfig } from '@neondatabase/serverless';
import { mountainDateKey } from './event-links';

// Test-only: redirect neon()'s HTTP driver at a local bridge in front of a
// real Postgres instance (see scripts/neon-http-bridge.js). Never set outside
// test/CI infra - neon() otherwise only ever talks to a real Neon endpoint.
// Restricted to loopback+http so an accidental/misconfigured value in a real
// environment can't redirect every query (including the full connection
// string, sent as a header on each request) to an arbitrary remote host.
function isLoopbackHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  } catch {
    return false;
  }
}

if (process.env.NEON_HTTP_BRIDGE_URL) {
  if (isLoopbackHttpUrl(process.env.NEON_HTTP_BRIDGE_URL)) {
    neonConfig.fetchEndpoint = process.env.NEON_HTTP_BRIDGE_URL;
  } else {
    console.warn(
      `NEON_HTTP_BRIDGE_URL is set but is not a loopback http:// URL - ignoring it. Value: ${process.env.NEON_HTTP_BRIDGE_URL}`
    );
  }
}

// Allow build to succeed without DATABASE_URL (for static pages)
// At runtime, pages that need the database will fail if it's not set
const databaseUrl = process.env.DATABASE_URL || 'postgresql://placeholder@localhost/placeholder';

export const sql = neon(databaseUrl);

// Types matching our database schema
export interface DbEvent {
  id: number;
  google_event_id: string;
  title: string;
  date: string;
  time: string;
  venue: string | null;
  address: string | null;
  description: string | null;
  ticket_url: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface DbPhoto {
  id: number;
  google_drive_id: string;
  title: string;
  category: 'performance' | 'backstage' | 'press' | 'promo';
  alt_text: string | null;
  optimized_url: string;
  width: number | null;
  height: number | null;
  order_index: number;
  created_at: Date;
  updated_at: Date;
}

export interface DbVideo {
  id: number;
  title: string;
  youtube_url: string;
  thumbnail_url: string | null;
  description: string | null;
  category: 'live' | 'music-video' | 'interview' | null;
  order_index: number;
  created_at: Date;
  updated_at: Date;
}

/** What started a sync: a Google push notification, a Vercel cron run, or anything else (manual call, script) */
export type SyncTrigger = 'webhook' | 'cron' | 'manual';

export interface DbSyncLog {
  id: number;
  sync_type: 'calendar' | 'photos' | 'videos';
  /** 'removals_held': completed, but the Removal guard held some removals */
  status: 'success' | 'removals_held' | 'error';
  message: string | null;
  synced_at: Date;
  /** NULL for rows logged before this column existed */
  triggered_by: SyncTrigger | null;
}

// Helper functions for common queries

export async function getEvents() {
  const result = await sql`
    SELECT * FROM events 
    ORDER BY date ASC
  `;
  return result as DbEvent[];
}

// getUpcomingEvents and getPastEvents split on the Mountain Time date, not the
// database's CURRENT_DATE. The database clock is on UTC, where the date rolls
// over at 5 PM MST / 6 PM MDT, before an evening show has started.

export async function getUpcomingEvents(): Promise<DbEvent[]> {
  const result = await sql`
    SELECT * FROM events 
    WHERE date >= ${mountainDateKey()}::date
    ORDER BY date ASC
  `;
  return result as DbEvent[];
}

export async function getPastEvents(limit = 5): Promise<DbEvent[]> {
  const result = await sql`
    SELECT * FROM events 
    WHERE date < ${mountainDateKey()}::date
    ORDER BY date DESC
    LIMIT ${limit}
  `;
  return result as DbEvent[];
}

export async function getEventById(id: number): Promise<DbEvent | null> {
  const result = await sql`SELECT * FROM events WHERE id = ${id}`;
  return (result[0] as DbEvent | undefined) ?? null;
}

export async function getPhotos(category?: DbPhoto['category']) {
  if (category) {
    const result = await sql`
      SELECT * FROM photos 
      WHERE category = ${category}
      ORDER BY order_index ASC, created_at DESC
    `;
    return result as DbPhoto[];
  }
  const result = await sql`
    SELECT * FROM photos 
    ORDER BY order_index ASC, created_at DESC
  `;
  return result as DbPhoto[];
}

export async function getVideos() {
  const result = await sql`
    SELECT * FROM videos
    ORDER BY order_index ASC, created_at DESC
  `;
  return result as DbVideo[];
}

/**
 * Clean up old sync logs to prevent unbounded table growth.
 * @param daysToKeep - Number of days of logs to retain (default: 30)
 * @returns Number of deleted log entries
 */
export async function cleanupOldSyncLogs(daysToKeep = 30): Promise<number> {
  const result = await sql`
    DELETE FROM sync_log
    WHERE synced_at < NOW() - INTERVAL '1 day' * ${daysToKeep}
    RETURNING id
  `;
  return result.length;
}

/** A Google push-notification receiver route, named by its path under /api */
export type WebhookEndpoint = 'webhook-calendar' | 'webhook-drive' | 'webhook-drive-videos';

/**
 * What a receiver saw: Google's 'sync' handshake for a new channel, a verified
 * change notification, or a notification refused because its channel is unknown.
 */
export type WebhookActivityKind = 'handshake' | 'notification' | 'rejected';

export interface DbWebhookActivity {
  endpoint: WebhookEndpoint;
  last_handshake_at: Date | null;
  last_notification_at: Date | null;
  notification_count: number;
  last_rejected_at: Date | null;
  rejected_count: number;
}

/**
 * Record one webhook delivery against its endpoint. Never throws: it only
 * feeds monitoring, so a DB hiccup here must not fail the webhook itself.
 */
export async function recordWebhookActivity(endpoint: WebhookEndpoint, kind: WebhookActivityKind): Promise<void> {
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

export async function getWebhookActivity(): Promise<DbWebhookActivity[]> {
  const result = await sql`
    SELECT * FROM webhook_activity
    ORDER BY endpoint ASC
  `;
  return result as DbWebhookActivity[];
}

export interface ContactRateLimitResult {
  /** Requests made by this IP in the current window, including this one */
  count: number;
  /** Whole seconds until the current window resets */
  retryAfterSeconds: number;
}

/**
 * Count one contact form submission against `ip` in a fixed window.
 * A single atomic upsert, so concurrent requests on different serverless
 * instances can't both slip under the limit: it starts a fresh window when
 * the IP is new or its window has expired, and otherwise increments the count.
 */
export async function incrementContactRateLimit(ip: string, windowSeconds: number): Promise<ContactRateLimitResult> {
  const result = await sql`
    INSERT INTO contact_rate_limits (ip, window_start, request_count)
    VALUES (${ip}, NOW(), 1)
    ON CONFLICT (ip)
    DO UPDATE SET
      window_start = CASE
        WHEN contact_rate_limits.window_start <= NOW() - make_interval(secs => ${windowSeconds})
          THEN NOW()
        ELSE contact_rate_limits.window_start
      END,
      request_count = CASE
        WHEN contact_rate_limits.window_start <= NOW() - make_interval(secs => ${windowSeconds})
          THEN 1
        ELSE contact_rate_limits.request_count + 1
      END
    RETURNING
      request_count,
      GREATEST(
        CEIL(EXTRACT(EPOCH FROM (window_start + make_interval(secs => ${windowSeconds}) - NOW()))),
        1
      )::int AS retry_after_seconds
  `;
  const row = result[0] as { request_count: number; retry_after_seconds: number };
  return {
    count: Number(row.request_count),
    retryAfterSeconds: Number(row.retry_after_seconds),
  };
}
