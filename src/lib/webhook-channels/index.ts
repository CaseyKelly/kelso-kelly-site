import { randomUUID } from 'crypto';
import { googleChannelProvider } from './google-provider';
import * as store from './store';
import { watchTargets } from './targets';
import type {
  Channel,
  ChannelHealth,
  ChannelProvider,
  ReconcileReport,
  RetireReason,
  StatusReport,
  StopAllReport,
  TargetName,
  WatchTarget,
} from './types';

export type * from './types';
export { watchTargets, siteUrl } from './targets';

/**
 * Renew a channel when less than this much of its life is left. The reconcile
 * cron runs every 12h, so 18h leaves one spare run before a channel lapses:
 * Drive channels (24h life) renew on the first run after creation that finds
 * them under 18h, calendar channels (7-day life) in their last day.
 */
export const RENEWAL_WINDOW_MS = 18 * 60 * 60 * 1000;

export interface WebhookChannels {
  /**
   * Make the live Channels match the configured Watch targets: renew channels
   * inside the renewal window (new channel first, then stop the old one),
   * create one for any target that has none, and retire duplicates, orphans and
   * stale rows. Never throws for a single channel; failures are in the report.
   */
  reconcile(): Promise<ReconcileReport>;
  /**
   * Whether a push notification came from a live channel of this target. Webhook
   * URLs are public, so this is what stops a forged notification triggering work:
   * only Google and our database know a live channel's resource ID.
   */
  verify(headers: Headers, target: TargetName): Promise<boolean>;
  /** Health of every channel, judged by the same rules reconcile acts on */
  status(): Promise<StatusReport>;
  /** Stop and delete every channel, configured or not */
  stopAll(): Promise<StopAllReport>;
}

interface Deps {
  provider?: ChannelProvider;
  targets?: () => WatchTarget[];
  now?: () => number;
}

function targetKey(kind: Channel['kind'], resourceKey: string): string {
  return `${kind}:${resourceKey}`;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Which target a channel serves, or why it serves none */
function classify(
  channel: Channel,
  targetsByKey: Map<string, WatchTarget>
): { target: WatchTarget } | { reason: Exclude<RetireReason, 'duplicate'> } {
  if (!channel.resourceKey) return { reason: 'missing-key' };
  const target = targetsByKey.get(targetKey(channel.kind, channel.resourceKey));
  if (!target) return { reason: 'orphan' };
  if (channel.endpoint !== target.endpoint) return { reason: 'stale-endpoint' };
  return { target };
}

export function createWebhookChannels(deps: Deps = {}): WebhookChannels {
  const provider = deps.provider ?? googleChannelProvider;
  const getTargets = deps.targets ?? (() => watchTargets());
  const now = deps.now ?? Date.now;

  /**
   * Sort channels into the one each target keeps (latest expiry), the extras
   * serving the same target, and channels serving no target.
   */
  function group(channels: Channel[], targets: WatchTarget[]) {
    const targetsByKey = new Map(targets.map((t) => [targetKey(t.kind, t.resourceKey), t]));
    const kept = new Map<TargetName, Channel>();
    const retire: { channel: Channel; reason: RetireReason }[] = [];
    const counts = new Map<TargetName, number>();
    /** channelId → the target it serves (duplicates included) */
    const serves = new Map<string, TargetName>();

    // Latest expiry first, so the first channel seen for a target is the keeper
    for (const channel of [...channels].sort((a, b) => b.expiration - a.expiration)) {
      const result = classify(channel, targetsByKey);
      if ('reason' in result) {
        retire.push({ channel, reason: result.reason });
        continue;
      }
      const name = result.target.name;
      serves.set(channel.channelId, name);
      counts.set(name, (counts.get(name) ?? 0) + 1);
      if (kept.has(name)) {
        retire.push({ channel, reason: 'duplicate' });
      } else {
        kept.set(name, channel);
      }
    }

    return { kept, retire, counts, serves };
  }

  function health(channel: Channel): ChannelHealth {
    const remaining = channel.expiration - now();
    if (remaining <= 0) return 'expired';
    if (remaining < RENEWAL_WINDOW_MS) return 'expiring_soon';
    return 'active';
  }

  /** Start a watch and record it. If recording fails, stop the watch so it isn't left live with no row. */
  async function openChannel(target: WatchTarget): Promise<string> {
    const channelId = `${target.kind}-${randomUUID()}`;
    const { resourceId, expiration } = await provider.watch(target, channelId);
    try {
      await store.insertChannel({
        channelId,
        kind: target.kind,
        resourceId,
        resourceKey: target.resourceKey,
        endpoint: target.endpoint,
        expiration,
      });
    } catch (error) {
      try {
        await provider.stop({ kind: target.kind, channelId, resourceId });
      } catch (stopError) {
        console.warn(`Could not stop unrecorded channel ${channelId}:`, stopError);
      }
      throw error;
    }
    return channelId;
  }

  /**
   * Stop a channel and delete its row. A failed stop is only logged: the
   * channel expires on its own, and once its row is gone verify() rejects
   * its notifications.
   */
  async function closeChannel(channel: Channel): Promise<void> {
    try {
      await provider.stop(channel);
    } catch (error) {
      console.warn(`Could not stop channel ${channel.channelId}, deleting its row anyway:`, error);
    }
    await store.deleteChannel(channel.channelId);
  }

  return {
    async reconcile() {
      const report: ReconcileReport = { ok: true, renewed: [], created: [], retired: [], failed: [] };
      const targets = getTargets();
      const { kept, retire } = group(await store.listChannels(), targets);

      // Make sure every target has a fresh channel before retiring anything,
      // so no target is ever left without a live channel.
      for (const target of targets) {
        const current = kept.get(target.name);
        if (current && health(current) === 'active') continue;

        let newChannelId: string;
        try {
          newChannelId = await openChannel(target);
        } catch (error) {
          // The current channel (if any) stays live and is retried next run
          report.failed.push({ target: target.name, reason: errorMessage(error) });
          continue;
        }

        if (!current) {
          report.created.push({ target: target.name, channelId: newChannelId });
          continue;
        }

        report.renewed.push({ target: target.name, from: current.channelId, to: newChannelId });
        try {
          await closeChannel(current);
        } catch (error) {
          report.failed.push({ target: target.name, channelId: current.channelId, reason: errorMessage(error) });
        }
      }

      for (const { channel, reason } of retire) {
        try {
          await closeChannel(channel);
          report.retired.push({ channelId: channel.channelId, kind: channel.kind, reason });
        } catch (error) {
          report.failed.push({ channelId: channel.channelId, reason: errorMessage(error) });
        }
      }

      report.ok = report.failed.length === 0;
      return report;
    },

    async verify(headers, targetName) {
      const channelId = headers.get('x-goog-channel-id');
      const resourceId = headers.get('x-goog-resource-id');
      if (!channelId || !resourceId) return false;

      const target = getTargets().find((t) => t.name === targetName);
      if (!target) return false;

      // Same rules reconcile uses: a channel it would retire, or one that has
      // expired, no longer counts as live
      const channel = await store.findChannel(channelId, resourceId);
      if (!channel || channel.expiration <= now()) return false;
      const result = classify(channel, new Map([[targetKey(target.kind, target.resourceKey), target]]));
      return 'target' in result;
    },

    async status() {
      const targets = getTargets();
      const channels = await store.listChannels();
      const { kept, counts, serves } = group(channels, targets);

      return {
        channels: channels.map((channel) => ({
          ...channel,
          target: serves.get(channel.channelId) ?? null,
          health: health(channel),
        })),
        missingTargets: targets.filter((t) => !kept.has(t.name)).map((t) => t.name),
        duplicatedTargets: Object.fromEntries([...counts].filter(([, count]) => count > 1)),
      };
    },

    async stopAll() {
      const report: StopAllReport = { stopped: 0, deleted: 0, failed: 0 };
      for (const channel of await store.listChannels()) {
        try {
          await provider.stop(channel);
          report.stopped++;
        } catch (error) {
          console.warn(`Could not stop channel ${channel.channelId}:`, error);
          report.failed++;
        }
        // Delete even if the stop failed: the channel may already have expired
        try {
          await store.deleteChannel(channel.channelId);
          report.deleted++;
        } catch (error) {
          console.error(`Could not delete channel ${channel.channelId}:`, error);
          report.failed++;
        }
      }
      return report;
    },
  };
}

/** The production instance: Google adapter, targets from env */
export const webhookChannels: WebhookChannels = createWebhookChannels();
