import type { ChannelProvider, ChannelKind, WatchTarget } from './types';

interface LiveWatch {
  channelId: string;
  kind: ChannelKind;
  resourceId: string;
  target: WatchTarget;
}

/**
 * In-memory adapter for tests. Tracks which watches are live on the "Google"
 * side, and can be told to reject the next watch or stop calls.
 */
export class FakeChannelProvider implements ChannelProvider {
  readonly live = new Map<string, LiveWatch>();
  /** Channel lifetime handed out by watch(), per kind */
  lifetimeMs: Record<ChannelKind, number> = { calendar: 7 * 24 * 3600_000, drive: 24 * 3600_000 };
  failNextWatch = 0;
  failStops = false;

  constructor(private readonly now: () => number) {}

  async watch(target: WatchTarget, channelId: string): Promise<{ resourceId: string; expiration: number }> {
    if (this.failNextWatch > 0) {
      this.failNextWatch--;
      throw new Error('Google rejected the watch');
    }
    const resourceId = `res-${target.resourceKey}`;
    this.live.set(channelId, { channelId, kind: target.kind, resourceId, target });
    return { resourceId, expiration: this.now() + this.lifetimeMs[target.kind] };
  }

  async stop(channel: { kind: ChannelKind; channelId: string; resourceId: string }): Promise<void> {
    if (this.failStops) throw new Error('Google rejected the stop');
    // Like Google, stopping an unknown channel is not an error here
    this.live.delete(channel.channelId);
  }

  /** Live watch IDs for a target, by name */
  liveFor(targetName: WatchTarget['name']): string[] {
    return [...this.live.values()].filter((w) => w.target.name === targetName).map((w) => w.channelId);
  }
}
