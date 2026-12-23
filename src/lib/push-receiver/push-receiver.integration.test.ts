import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as postCalendar } from '@/app/api/webhook-calendar/route';
import { POST as postPhotos } from '@/app/api/webhook-drive/route';
import { POST as postVideos } from '@/app/api/webhook-drive-videos/route';
import { contentSync, type ContentSync, type SyncResult } from '@/lib/content-sync';
import { sql } from '@/lib/db';
import { triggerYoutubeSyncWorkflow } from '@/lib/github-actions';
import { sendWebhookAlert, type WebhookAlert } from '@/lib/notifications';
import { reportError } from '@/lib/report-error';
import { createWebhookChannels, watchTargets, type TargetName } from '@/lib/webhook-channels';
import { insertChannel } from '@/lib/webhook-channels/store';
import { channelToken } from '@/lib/webhook-token';
import { createPushReceiver } from './index';
import { recordActivity } from './store';

vi.mock('@/lib/content-sync', () => ({ contentSync: { run: vi.fn() } }));
vi.mock('@/lib/github-actions', () => ({ triggerYoutubeSyncWorkflow: vi.fn() }));
vi.mock('@/lib/notifications', () => ({ sendWebhookAlert: vi.fn() }));
vi.mock('@/lib/report-error', () => ({ reportError: vi.fn() }));

const targets = watchTargets({
  SITE_URL: 'https://example.test',
  GOOGLE_CALENDAR_ID: 'cal-id',
  GOOGLE_DRIVE_PHOTOS_FOLDER_ID: 'photos-folder',
  GOOGLE_DRIVE_VIDEOS_FOLDER_ID: 'videos-folder',
});
const channels = createWebhookChannels({ targets: () => targets });

const TARGETS = [
  { target: 'calendar', endpoint: 'webhook-calendar', work: 'shows' },
  { target: 'photos', endpoint: 'webhook-drive', work: 'photos' },
  { target: 'videos', endpoint: 'webhook-drive-videos', work: 'youtube' },
] as const;

const synced: SyncResult = {
  success: true,
  outcome: 'synced',
  message: 'Sync complete',
  details: {} as SyncResult['details'],
};

/** The work started, in order */
let started: string[];
let alerts: WebhookAlert[];
let runSync: ContentSync['run'];
let startYoutubeUpload: () => Promise<void>;

function receiver(overrides: Parameters<typeof createPushReceiver>[0] = {}) {
  return createPushReceiver({
    channels,
    contentSync: { run: runSync },
    startYoutubeUpload,
    sendAlert: async (alert) => {
      alerts.push(alert);
    },
    ...overrides,
  });
}

function message(target: TargetName, headers: Record<string, string> = {}): Request {
  return new Request('https://example.test/api/receiver', {
    method: 'POST',
    headers: {
      'x-goog-channel-id': `${target}-channel`,
      'x-goog-resource-id': `${target}-resource`,
      'x-goog-resource-state': 'exists',
      ...headers,
    },
  });
}

const handshake = (target: TargetName, token?: string): Request =>
  message(target, { 'x-goog-resource-state': 'sync', ...(token && { 'x-goog-channel-token': token }) });

beforeEach(async () => {
  vi.clearAllMocks();
  vi.stubEnv('GOOGLE_PRIVATE_KEY', 'test-private-key');
  await sql`TRUNCATE webhook_activity, webhook_channels RESTART IDENTITY`;
  for (const target of targets) {
    await insertChannel({
      channelId: `${target.name}-channel`,
      kind: target.kind,
      resourceId: `${target.name}-resource`,
      resourceKey: target.resourceKey,
      endpoint: target.endpoint,
      expiration: Date.now() + 3600_000,
    });
  }
  started = [];
  alerts = [];
  runSync = async (type, { trigger }) => {
    expect(trigger).toBe('webhook');
    started.push(type);
    return synced;
  };
  startYoutubeUpload = async () => {
    started.push('youtube');
  };
});

describe.each(TARGETS)('receive for $target', ({ target, endpoint, work }) => {
  it('starts the work a verified push notification calls for', async () => {
    const response = await receiver().receive(message(target), target);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ received: true });
    expect(started).toEqual([work]);
    expect(alerts).toEqual([]);
    expect(await receiver().activity()).toMatchObject([{ endpoint, notification_count: 1, rejected_count: 0 }]);
  });

  it.each(['change', 'update', 'not_exists', 'add', 'remove', 'trash', 'untrash', 'something-new'])(
    'starts it for a "%s" change too',
    async (state) => {
      await receiver().receive(message(target, { 'x-goog-resource-state': state }), target);
      expect(started).toEqual([work]);
    }
  );

  it('starts it when Google names no kind of change', async () => {
    const request = message(target);
    request.headers.delete('x-goog-resource-state');
    await receiver().receive(request, target);
    expect(started).toEqual([work]);
  });

  it('answers a handshake without starting work, before the channel is stored', async () => {
    await sql`TRUNCATE webhook_channels`;
    const response = await receiver().receive(handshake(target, channelToken(`${target}-channel`)), target);

    expect(response.status).toBe(200);
    expect(started).toEqual([]);
    const [activity] = await receiver().activity();
    expect(activity).toMatchObject({ endpoint, notification_count: 0, rejected_count: 0 });
    expect(activity.last_handshake_at).not.toBeNull();
  });

  it.each([
    ['no token', undefined],
    ['a forged token', 'forged'],
    ["another channel's token", 'other'],
  ])('refuses a handshake with %s', async (_name, token) => {
    const sent = token === 'other' ? channelToken('another-channel') : token;
    const response = await receiver().receive(handshake(target, sent), target);

    expect(response.status).toBe(403);
    expect(started).toEqual([]);
    const [activity] = await receiver().activity();
    expect(activity).toMatchObject({ endpoint, last_handshake_at: null, rejected_count: 1 });
  });

  it('refuses a push notification from an unknown channel', async () => {
    const response = await receiver().receive(message(target, { 'x-goog-channel-id': 'forged' }), target);

    expect(response.status).toBe(403);
    expect(started).toEqual([]);
    expect(await receiver().activity()).toMatchObject([{ endpoint, notification_count: 0, rejected_count: 1 }]);
  });

  it("refuses a push notification from another target's channel", async () => {
    const other = target === 'photos' ? 'videos' : 'photos';
    const response = await receiver().receive(message(other), target);

    expect(response.status).toBe(403);
    expect(started).toEqual([]);
    expect(await receiver().activity()).toMatchObject([{ endpoint, notification_count: 0, rejected_count: 1 }]);
  });

  it('answers 503 so Google retries when the channel cannot be checked', async () => {
    const error = new Error('db down');
    const response = await receiver({ channels: { verify: () => Promise.reject(error) } }).receive(
      message(target),
      target
    );

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'Try again later' });
    expect(started).toEqual([]);
    expect(alerts).toEqual([]);
    expect(reportError).toHaveBeenCalledExactlyOnceWith(error, { area: endpoint });
  });
});

describe('when the work fails', () => {
  it.each(['calendar', 'photos'] as const)(
    'emails about a failed %s run and answers 200, leaving Sentry to content sync',
    async (target) => {
      runSync = async () => ({ ...synced, success: false, outcome: 'failed', message: 'Google is down' });
      const response = await receiver().receive(message(target), target);

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ received: true });
      expect(alerts).toMatchObject([{ type: 'push_failed', details: { error: 'Google is down' } }]);
      expect(reportError).not.toHaveBeenCalled();
    }
  );

  it('emails and reports a YouTube upload that could not start, and answers 200', async () => {
    const error = new Error('GitHub is down');
    startYoutubeUpload = () => Promise.reject(error);
    const response = await receiver().receive(message('videos'), 'videos');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ received: true });
    expect(alerts).toMatchObject([{ type: 'push_failed', details: { error: 'Error: GitHub is down' } }]);
    expect(reportError).toHaveBeenCalledExactlyOnceWith(error, { area: 'webhook-drive-videos' });
  });
});

describe('activity', () => {
  it('counts messages per endpoint and keeps earlier timestamps', async () => {
    await recordActivity('webhook-drive', 'handshake');
    await recordActivity('webhook-drive', 'notification');
    await recordActivity('webhook-drive', 'notification');
    await recordActivity('webhook-drive', 'rejected');
    await recordActivity('webhook-calendar', 'notification');

    const [calendar, photos] = await receiver().activity();
    expect(calendar).toMatchObject({
      endpoint: 'webhook-calendar',
      last_handshake_at: null,
      notification_count: 1,
      last_rejected_at: null,
      rejected_count: 0,
    });
    expect(photos).toMatchObject({ endpoint: 'webhook-drive', notification_count: 2, rejected_count: 1 });
    expect(photos.last_handshake_at).not.toBeNull();
    expect(photos.last_notification_at).not.toBeNull();
    expect(photos.last_rejected_at).not.toBeNull();
  });
});

// The only tests that use the production receiver, so they also cover its real wiring
describe('routes', () => {
  const posts = { calendar: postCalendar, photos: postPhotos, videos: postVideos };

  beforeEach(() => {
    vi.stubEnv('SITE_URL', 'https://example.test');
    vi.stubEnv('GOOGLE_CALENDAR_ID', 'cal-id');
    vi.stubEnv('GOOGLE_DRIVE_PHOTOS_FOLDER_ID', 'photos-folder');
    vi.stubEnv('GOOGLE_DRIVE_VIDEOS_FOLDER_ID', 'videos-folder');
    vi.mocked(contentSync.run).mockResolvedValue({ ...synced, success: false, outcome: 'failed' });
    vi.mocked(triggerYoutubeSyncWorkflow).mockRejectedValue(new Error('GitHub is down'));
  });

  it.each(TARGETS)('/api/$endpoint starts the work for $target and emails when it fails', async (row) => {
    const { target, endpoint, work } = row;
    expect(targets.find((t) => t.name === target)?.endpoint).toBe(`https://example.test/api/${endpoint}`);

    const response = await posts[target](message(target));

    expect(response.status).toBe(200);
    if (work === 'youtube') {
      expect(triggerYoutubeSyncWorkflow).toHaveBeenCalledOnce();
      expect(contentSync.run).not.toHaveBeenCalled();
    } else {
      expect(contentSync.run).toHaveBeenCalledExactlyOnceWith(work, { trigger: 'webhook' });
      expect(triggerYoutubeSyncWorkflow).not.toHaveBeenCalled();
    }
    expect(sendWebhookAlert).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ type: 'push_failed' }));
    expect(await receiver().activity()).toMatchObject([{ endpoint, notification_count: 1 }]);
  });
});
