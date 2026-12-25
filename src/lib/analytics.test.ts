import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const posthog = { init: vi.fn(), capture: vi.fn() };
vi.mock('posthog-js', () => ({ default: posthog }));

const BOOKING = { event_type: 'Wedding', song_request: false };

// The module keeps the loaded client, so each test gets a fresh copy
let analytics: typeof import('./analytics');

beforeEach(async () => {
  vi.resetAllMocks();
  vi.resetModules();
  vi.stubEnv('NEXT_PUBLIC_POSTHOG_KEY', 'phc_test');
  vi.stubGlobal('navigator', { doNotTrack: null });
  analytics = await import('./analytics');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function startAndTrack(): Promise<void> {
  analytics.startAnalytics();
  analytics.track('booking_request_sent', BOOKING);
  await vi.dynamicImportSettled();
}

describe('analytics', () => {
  it('starts once with form fields masked, then sends events', async () => {
    await startAndTrack();
    expect(posthog.init).toHaveBeenCalledTimes(1);
    expect(posthog.init).toHaveBeenCalledWith(
      'phc_test',
      expect.objectContaining({ session_recording: { maskAllInputs: true } })
    );
    expect(posthog.capture).toHaveBeenCalledWith('booking_request_sent', BOOKING);
  });

  it('does nothing without a key', async () => {
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_KEY', '');
    await startAndTrack();
    expect(posthog.init).not.toHaveBeenCalled();
    expect(posthog.capture).not.toHaveBeenCalled();
  });

  it('never loads for a visitor with Do Not Track on', async () => {
    vi.stubGlobal('navigator', { doNotTrack: '1' });
    await startAndTrack();
    expect(posthog.init).not.toHaveBeenCalled();
  });

  it('survives PostHog failing to start', async () => {
    posthog.init.mockImplementation(() => {
      throw new Error('blocked');
    });
    await startAndTrack();
    expect(posthog.init).toHaveBeenCalled();
    expect(posthog.capture).not.toHaveBeenCalled();
  });
});
