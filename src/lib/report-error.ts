import * as Sentry from '@sentry/nextjs';

export interface ReportErrorContext {
  /** Which job or route failed, e.g. 'sync-calendar' or 'webhook-drive'. Sent as the `area` tag. */
  area: string;
  /** Extra low-cardinality tags to filter on in Sentry */
  tags?: Record<string, string>;
  /** Extra detail attached to the event (not indexed) */
  extra?: Record<string, unknown>;
}

/**
 * Send a caught error to Sentry as an issue.
 *
 * Routes here catch their errors and return JSON (webhooks must still answer
 * Google with a 200), so Next.js never sees them and Sentry's automatic
 * request-error capture misses them. Call this from those catch blocks.
 * A no-op when Sentry isn't initialized (tests, local dev without a DSN).
 */
export function reportError(error: unknown, context: ReportErrorContext): void {
  Sentry.captureException(error, {
    tags: { area: context.area, ...context.tags },
    extra: context.extra,
  });
}
