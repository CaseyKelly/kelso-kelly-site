import { describe, it, expect, beforeEach } from 'vitest';
import { sql } from '../db';
import { createWebhookChannels, RENEWAL_WINDOW_MS, watchTargets } from './index';
import { FakeChannelProvider } from './fake-provider';
import { listChannels, insertChannel } from './store';
import type { Channel, WatchTarget } from './types';

const HOUR = 3600_000;
const ENV = {
  SITE_URL: 'https://example.test',
  GOOGLE_CALENDAR_ID: 'cal-id',
  GOOGLE_DRIVE_PHOTOS_FOLDER_ID: 'photos-folder',
  GOOGLE_DRIVE_VIDEOS_FOLDER_ID: 'videos-folder',
};

let clock: number;
let provider: FakeChannelProvider;
let targets: WatchTarget[];

function channels() {
  return createWebhookChannels({ provider, targets: () => targets, now: () => clock });
}

function target(name: WatchTarget['name']): WatchTarget {
  return targets.find((t) => t.name === name)!;
}

/** A row as an earlier run (or older code) would have left it */
async function seed(
  name: WatchTarget['name'],
  channelId: string,
  expiresInMs: number,
  overrides: Partial<Channel> = {}
) {
  const t = target(name);
  const channel: Channel = {
    channelId,
    kind: t.kind,
    resourceId: `res-${t.resourceKey}`,
    resourceKey: t.resourceKey,
    endpoint: t.endpoint,
    expiration: clock + expiresInMs,
    ...overrides,
  };
  await insertChannel(channel);
  provider.live.set(channelId, { channelId, kind: channel.kind, resourceId: channel.resourceId, target: t });
  return channel;
}

function notification(channel: Pick<Channel, 'channelId' | 'resourceId'>): Headers {
  return new Headers({ 'x-goog-channel-id': channel.channelId, 'x-goog-resource-id': channel.resourceId });
}

beforeEach(async () => {
  await sql.query('TRUNCATE webhook_channels RESTART IDENTITY', []);
  clock = Date.UTC(2026, 11, 1);
  provider = new FakeChannelProvider(() => clock);
  targets = watchTargets(ENV);
});

describe('reconcile', () => {
  it('creates a channel for every configured target when there are none', async () => {
    const report = await channels().reconcile();

    expect(report.ok).toBe(true);
    expect(report.created.map((c) => c.target).sort()).toEqual(['calendar', 'photos', 'videos']);
    const rows = await listChannels();
    expect(rows).toHaveLength(3);
    expect(rows.find((r) => r.resourceKey === 'photos-folder')?.endpoint).toBe(
      'https://example.test/api/webhook-drive'
    );
    expect(provider.live.size).toBe(3);
  });

  it('is a no-op when every target has a channel outside the renewal window', async () => {
    await seed('calendar', 'cal-1', 5 * 24 * HOUR);
    await seed('photos', 'photos-1', 20 * HOUR);
    await seed('videos', 'videos-1', 20 * HOUR);

    const report = await channels().reconcile();

    expect(report).toEqual({ ok: true, renewed: [], created: [], retired: [], failed: [] });
  });

  it('renews a channel inside the renewal window: new channel live, old one stopped and deleted', async () => {
    await seed('calendar', 'cal-1', 5 * 24 * HOUR);
    await seed('photos', 'photos-old', RENEWAL_WINDOW_MS - HOUR);
    await seed('videos', 'videos-1', 20 * HOUR);

    const report = await channels().reconcile();

    expect(report.renewed).toHaveLength(1);
    expect(report.renewed[0]).toMatchObject({ target: 'photos', from: 'photos-old' });
    const newId = report.renewed[0].to;
    expect(provider.liveFor('photos')).toEqual([newId]);
    expect((await listChannels()).map((r) => r.channelId)).not.toContain('photos-old');
  });

  it('renews an already-expired channel', async () => {
    await seed('photos', 'photos-old', -HOUR);
    targets = [target('photos')];

    const report = await channels().reconcile();

    expect(report.renewed).toMatchObject([{ target: 'photos', from: 'photos-old' }]);
  });

  it('keeps the old channel when creating its replacement fails', async () => {
    await seed('photos', 'photos-old', 2 * HOUR);
    targets = [target('photos')];
    provider.failNextWatch = 1;

    const report = await channels().reconcile();

    expect(report.ok).toBe(false);
    expect(report.failed).toMatchObject([{ target: 'photos' }]);
    expect((await listChannels()).map((r) => r.channelId)).toEqual(['photos-old']);
    expect(provider.liveFor('photos')).toEqual(['photos-old']);
  });

  it('keeps the later-expiring of two channels for the same target and retires the other', async () => {
    await seed('photos', 'photos-early', 19 * HOUR);
    await seed('photos', 'photos-late', 22 * HOUR);
    targets = [target('photos')];

    const report = await channels().reconcile();

    expect(report.retired).toEqual([{ channelId: 'photos-early', kind: 'drive', reason: 'duplicate' }]);
    expect((await listChannels()).map((r) => r.channelId)).toEqual(['photos-late']);
    expect(provider.liveFor('photos')).toEqual(['photos-late']);
  });

  it('does not treat the photos and videos channels as duplicates (regression: 40284d3)', async () => {
    await seed('photos', 'photos-1', 20 * HOUR);
    await seed('videos', 'videos-1', 20 * HOUR);
    targets = [target('photos'), target('videos')];

    const report = await channels().reconcile();

    expect(report.retired).toEqual([]);
    expect(await listChannels()).toHaveLength(2);
  });

  it('retires channels with no target key, an unconfigured target, or a stale endpoint', async () => {
    await seed('calendar', 'cal-legacy', 5 * 24 * HOUR, { resourceKey: null });
    await seed('videos', 'videos-orphan', 20 * HOUR);
    await seed('photos', 'photos-stale', 20 * HOUR, { endpoint: 'https://old-host.test/api/webhook-drive' });
    targets = [target('calendar'), target('photos')]; // videos no longer configured

    const report = await channels().reconcile();

    expect(report.retired.map((r) => [r.channelId, r.reason]).sort()).toEqual([
      ['cal-legacy', 'missing-key'],
      ['photos-stale', 'stale-endpoint'],
      ['videos-orphan', 'orphan'],
    ]);
    expect(report.created.map((c) => c.target).sort()).toEqual(['calendar', 'photos']);
    expect(provider.live.has('videos-orphan')).toBe(false);
  });

  it('still deletes a retired row when Google refuses to stop the channel', async () => {
    await seed('videos', 'videos-orphan', 20 * HOUR);
    targets = [];
    provider.failStops = true;

    const report = await channels().reconcile();

    expect(report.ok).toBe(true);
    expect(await listChannels()).toEqual([]);
  });

  it('stops the new watch when recording it fails, so no live channel is left without a row', async () => {
    targets = [target('photos')];
    await sql.query(
      `CREATE OR REPLACE FUNCTION reject_channel_insert() RETURNS trigger AS $$
       BEGIN RAISE EXCEPTION 'insert rejected'; END; $$ LANGUAGE plpgsql`,
      []
    );
    await sql.query(
      'CREATE TRIGGER reject_channel_insert BEFORE INSERT ON webhook_channels FOR EACH ROW EXECUTE FUNCTION reject_channel_insert()',
      []
    );
    try {
      const report = await channels().reconcile();
      expect(report.failed).toMatchObject([{ target: 'photos' }]);
      expect(provider.live.size).toBe(0);
    } finally {
      await sql.query('DROP TRIGGER reject_channel_insert ON webhook_channels', []);
    }
  });
});

describe('verify', () => {
  it('accepts a notification from a live channel of the target', async () => {
    const photos = await seed('photos', 'photos-1', 20 * HOUR);
    expect(await channels().verify(notification(photos), 'photos')).toBe(true);
  });

  it('rejects a videos channel arriving on the photos target', async () => {
    const videos = await seed('videos', 'videos-1', 20 * HOUR);
    expect(await channels().verify(notification(videos), 'photos')).toBe(false);
    expect(await channels().verify(notification(videos), 'videos')).toBe(true);
  });

  it('rejects a forged resource ID, an unknown channel, and missing headers', async () => {
    const photos = await seed('photos', 'photos-1', 20 * HOUR);
    expect(await channels().verify(notification({ ...photos, resourceId: 'forged' }), 'photos')).toBe(false);
    expect(await channels().verify(notification({ channelId: 'nope', resourceId: photos.resourceId }), 'photos')).toBe(
      false
    );
    expect(await channels().verify(new Headers(), 'photos')).toBe(false);
  });

  it('rejects an expired channel and one delivering to an old endpoint', async () => {
    const expired = await seed('photos', 'photos-expired', -HOUR);
    const stale = await seed('videos', 'videos-stale', 20 * HOUR, {
      endpoint: 'https://old-host.test/api/webhook-drive-videos',
    });
    expect(await channels().verify(notification(expired), 'photos')).toBe(false);
    expect(await channels().verify(notification(stale), 'videos')).toBe(false);
  });

  it('rejects a legacy row with no target key', async () => {
    const legacy = await seed('calendar', 'cal-legacy', 5 * 24 * HOUR, { resourceKey: null });
    expect(await channels().verify(notification(legacy), 'calendar')).toBe(false);
  });
});

describe('status', () => {
  it('agrees with what reconcile would do', async () => {
    await seed('calendar', 'cal-1', 5 * 24 * HOUR);
    await seed('photos', 'photos-fresh', 19 * HOUR);
    await seed('photos', 'photos-due', RENEWAL_WINDOW_MS - HOUR);
    await seed('videos', 'videos-legacy', 20 * HOUR, { resourceKey: null });

    const status = await channels().status();

    const byId = Object.fromEntries(status.channels.map((c) => [c.channelId, c]));
    expect(byId['cal-1']).toMatchObject({ target: 'calendar', health: 'active' });
    // A fresh 24h Drive channel is not "expiring soon" (regression: status route used a 24h window)
    expect(byId['photos-fresh']).toMatchObject({ target: 'photos', health: 'active' });
    expect(byId['photos-due']).toMatchObject({ target: 'photos', health: 'expiring_soon' });
    expect(byId['videos-legacy'].target).toBeNull();
    expect(status.duplicatedTargets).toEqual({ photos: 2 });
    expect(status.missingTargets).toEqual(['videos']);
  });
});

describe('stopAll', () => {
  it('stops and deletes every channel', async () => {
    await seed('calendar', 'cal-1', 5 * 24 * HOUR);
    await seed('photos', 'photos-1', 20 * HOUR);

    const report = await channels().stopAll();

    expect(report).toEqual({ stopped: 2, deleted: 2, failed: 0 });
    expect(await listChannels()).toEqual([]);
    expect(provider.live.size).toBe(0);
  });
});
