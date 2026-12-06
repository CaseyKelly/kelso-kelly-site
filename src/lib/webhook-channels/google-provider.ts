import { watchCalendar, stopWatchingCalendar } from '@/lib/google-calendar';
import { watchFolder, stopWatchingFolder } from '@/lib/google-drive';
import type { ChannelProvider } from './types';

/** Adapter: watches and stops channels through the Google Calendar and Drive APIs */
export const googleChannelProvider: ChannelProvider = {
  async watch(target, channelId) {
    const result =
      target.kind === 'calendar'
        ? await watchCalendar(target.endpoint, channelId, target.resourceKey)
        : await watchFolder(target.endpoint, channelId, target.resourceKey);
    return { resourceId: result.resourceId, expiration: result.expiration };
  },

  async stop(channel) {
    // Both helpers treat a 404 (already expired) as success
    if (channel.kind === 'calendar') {
      await stopWatchingCalendar(channel.channelId, channel.resourceId);
    } else {
      await stopWatchingFolder(channel.channelId, channel.resourceId);
    }
  },
};
