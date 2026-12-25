import type { PostHog } from 'posthog-js';

/**
 * Product analytics (PostHog). Page views, clicks and session recordings are
 * automatic; the site sends anything else through track().
 *
 * Off unless NEXT_PUBLIC_POSTHOG_KEY is set, which it only is in production,
 * so local, preview and CI traffic never reaches PostHog. The library loads in
 * its own chunk after the page. Nothing here throws or blocks: a failed load
 * just means no analytics.
 */

interface AnalyticsEvents {
  /** The contact form was sent. Never add what the visitor typed. */
  booking_request_sent: { event_type: string; song_request: boolean };
}

let client: Promise<PostHog | null> | null = null;

function load(): Promise<PostHog | null> | null {
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;
  // PostHog's own respect_dnt still loads the library and calls its servers
  if (!key || navigator.doNotTrack === '1') return null;
  client ??= import('posthog-js')
    .then(({ default: posthog }) => {
      posthog.init(key, {
        api_host: 'https://us.i.posthog.com',
        defaults: '2026-08-30',
        // The contact form takes names, email addresses and messages
        session_recording: { maskAllInputs: true },
      });
      return posthog;
    })
    .catch(() => null);
  return client;
}

export function startAnalytics(): void {
  void load();
}

export function track<E extends keyof AnalyticsEvents>(event: E, properties: AnalyticsEvents[E]): void {
  void load()?.then((posthog) => posthog?.capture(event, properties));
}
