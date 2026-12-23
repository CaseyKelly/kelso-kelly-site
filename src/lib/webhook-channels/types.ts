/** The Watch targets the site knows about (see CONTEXT.md) */
export type TargetName = 'calendar' | 'photos' | 'videos';

export type ChannelKind = 'calendar' | 'drive';

/** A Google resource we want push notifications for, and where they go */
export interface WatchTarget {
  name: TargetName;
  kind: ChannelKind;
  /** Google ID of the watched resource: calendar ID or Drive folder ID */
  resourceKey: string;
  /** Full URL Google delivers this target's notifications to */
  endpoint: string;
}

/** One live Google watch, as stored in webhook_channels */
export interface Channel {
  channelId: string;
  kind: ChannelKind;
  /** Google's ID for the watched resource, echoed back in every notification */
  resourceId: string;
  /** Which target this channel serves; null for rows created before `resource_key` was added */
  resourceKey: string | null;
  endpoint: string | null;
  /** Unix ms */
  expiration: number;
}

/**
 * The seam to Google. The Google adapter talks to Calendar/Drive; tests use
 * the in-memory fake.
 */
export interface ChannelProvider {
  /** Start a watch on the target. Throws if Google rejects it. */
  watch(target: WatchTarget, channelId: string): Promise<{ resourceId: string; expiration: number }>;
  /** Stop a watch. A channel Google no longer knows (already expired) counts as stopped. */
  stop(channel: Pick<Channel, 'kind' | 'channelId' | 'resourceId'>): Promise<void>;
}

export type RetireReason =
  /** Another channel serves the same target and expires later */
  | 'duplicate'
  /** Serves a target that is no longer configured */
  | 'orphan'
  /** Row from before `resource_key` was added, so its target is unknown */
  | 'missing-key'
  /** Delivers to an endpoint the target no longer uses (e.g. SITE_URL changed) */
  | 'stale-endpoint';

export interface ReconcileReport {
  ok: boolean;
  /** Channels replaced because they were close to expiry */
  renewed: { target: TargetName; from: string; to: string }[];
  /** Channels created for targets that had none */
  created: { target: TargetName; channelId: string }[];
  retired: { channelId: string; kind: ChannelKind; reason: RetireReason }[];
  failed: { target?: TargetName; channelId?: string; reason: string }[];
}

export type ChannelHealth = 'active' | 'expiring_soon' | 'expired';

export interface ChannelStatus extends Channel {
  /** The target this channel serves, or null if it serves none (reconcile will retire it) */
  target: TargetName | null;
  health: ChannelHealth;
}

export interface StatusReport {
  channels: ChannelStatus[];
  /** Configured targets with no live channel (reconcile will create one) */
  missingTargets: TargetName[];
  /** Targets served by more than one channel, with the count (reconcile will retire the extras) */
  duplicatedTargets: Partial<Record<TargetName, number>>;
}

export interface StopAllReport {
  stopped: number;
  deleted: number;
  failed: number;
}
