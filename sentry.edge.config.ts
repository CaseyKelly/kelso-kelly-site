import * as Sentry from '@sentry/nextjs';

import { sentryDataCollection } from '@/lib/sentry-data-collection';

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  tracesSampleRate: 1,
  debug: false,
  dataCollection: sentryDataCollection,
  // Forward console.warn/console.error to Sentry Logs. Vercel keeps runtime
  // logs for about a day; this keeps webhook rejections, sync failures and
  // renewal problems searchable for longer. log/info stay in Vercel only.
  integrations: [Sentry.consoleLoggingIntegration({ levels: ['warn', 'error'] })],
});
