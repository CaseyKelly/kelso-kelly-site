import type { DbWebhookChannel } from './db';

/**
 * How close to expiry a channel must be before the renewal crons replace it.
 * Calendar channels live 7 days and the daily cron renews them below 24h left;
 * Drive channels live 24h and the 12-hourly cron renews them below 18h left.
 * The status route uses the same values, so "expiring_soon" means "the next
 * cron run will renew this".
 */
export const RENEWAL_THRESHOLD_MS: Record<DbWebhookChannel['resource_type'], number> = {
  calendar: 24 * 60 * 60 * 1000,
  drive: 18 * 60 * 60 * 1000,
};

/**
 * What a channel watches. Two channels with the same key are duplicates.
 * Drive channels watch different folders (photos, videos), so the folder is
 * part of the key: keying on resource_type alone treats the normal
 * photos + videos pair as duplicates.
 */
export function channelTargetKey(channel: Pick<DbWebhookChannel, 'resource_type' | 'folder_id'>): string {
  return channel.folder_id ? `${channel.resource_type}:${channel.folder_id}` : channel.resource_type;
}
