import * as Sentry from '@sentry/nextjs';

import type { WebhookEndpoint } from '@/lib/push-receiver/types';

/**
 * The job or route that failed, sent as Sentry's `area` tag. A fixed list so a
 * typo can't split one area's issues across two tag values.
 */
export type ReportArea =
  | 'sync-calendar'
  | 'sync-photos'
  | 'sync-videos'
  | WebhookEndpoint
  | 'reconcile-webhooks'
  | 'cleanup-sync-logs'
  | 'alert-email'
  | 'contact';

export interface ReportErrorContext {
  area: ReportArea;
  /** Extra low-cardinality tags to filter on in Sentry */
  tags?: Record<string, string>;
  /** Extra detail attached to the event (not indexed) */
  extra?: Record<string, unknown>;
}

/**
 * Send a caught error to Sentry as an issue.
 *
 * Routes here catch their errors and return JSON (push receivers must still
 * answer Google), so Next.js never sees them and Sentry's automatic
 * request-error capture misses them. Call this from those catch blocks.
 * A no-op when Sentry isn't initialized (tests, local dev without a DSN).
 */
export function reportError(error: unknown, context: ReportErrorContext): void {
  Sentry.captureException(error, {
    tags: { area: context.area, ...context.tags },
    extra: context.extra,
  });
}
