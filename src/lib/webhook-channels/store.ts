import { sql } from '@/lib/db';
import type { Channel } from './types';

/** A webhook_channels row, as selected here */
interface DbWebhookChannel {
  channel_id: string;
  resource_type: Channel['kind'];
  resource_id: string;
  resource_key: string | null;
  webhook_url: string | null;
  expiration: number | string;
}

function toChannel(row: DbWebhookChannel): Channel {
  return {
    channelId: row.channel_id,
    kind: row.resource_type,
    resourceId: row.resource_id,
    resourceKey: row.resource_key,
    endpoint: row.webhook_url,
    // BIGINT may come back as a string
    expiration: Number(row.expiration),
  };
}

export async function listChannels(): Promise<Channel[]> {
  const rows = await sql`
    SELECT channel_id, resource_type, resource_id, resource_key, webhook_url, expiration
    FROM webhook_channels
    ORDER BY expiration ASC
  `;
  return (rows as DbWebhookChannel[]).map(toChannel);
}

export async function findChannel(channelId: string, resourceId: string): Promise<Channel | null> {
  const rows = await sql`
    SELECT channel_id, resource_type, resource_id, resource_key, webhook_url, expiration
    FROM webhook_channels
    WHERE channel_id = ${channelId} AND resource_id = ${resourceId}
    LIMIT 1
  `;
  return rows.length > 0 ? toChannel(rows[0] as DbWebhookChannel) : null;
}

export async function insertChannel(channel: Channel): Promise<void> {
  // folder_id is still written for Drive channels so a rollback to code that
  // reads it keeps working; drop it once that window has passed.
  const folderId = channel.kind === 'drive' ? channel.resourceKey : null;
  await sql`
    INSERT INTO webhook_channels
      (channel_id, resource_type, resource_id, resource_key, webhook_url, folder_id, expiration, last_renewed_at, renewal_failures)
    VALUES
      (${channel.channelId}, ${channel.kind}, ${channel.resourceId}, ${channel.resourceKey}, ${channel.endpoint}, ${folderId}, ${channel.expiration}, NOW(), 0)
  `;
}

export async function deleteChannel(channelId: string): Promise<void> {
  await sql`DELETE FROM webhook_channels WHERE channel_id = ${channelId}`;
}
