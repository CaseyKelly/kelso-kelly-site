import { sql, type DbPhoto, type DbSyncLog } from '@/lib/db';
import type { PhotoAsset, PhotoItem, ShowItem, VideoItem } from './types';

export type WriteAction = 'created' | 'updated' | 'unchanged';

const PHOTO_CATEGORY: DbPhoto['category'] = 'performance';

/** How a run's message records held removals; lastRun looks for it */
export const HELD_LABEL = 'Held: ';

/** Added to a failed run's message once its spell of failures has been emailed about; lastRun looks for it */
export const FAILURE_EMAILED = ' (failure emailed)';

/** The same, for a run that failed as a whole rather than on some items */
export const RUN_FAILURE_EMAILED = ' (whole run failure emailed)';

/**
 * Read the outcome of an upsert that ends in `RETURNING (xmax = 0) AS inserted`.
 * No row means its WHERE clause found nothing to change.
 */
function writeAction(rows: Record<string, unknown>[]): WriteAction {
  if (rows.length === 0) return 'unchanged';
  return rows[0].inserted ? 'created' : 'updated';
}

export async function listShowKeys(): Promise<Set<string>> {
  const rows = await sql`SELECT google_event_id FROM events`;
  return new Set(rows.map((r) => r.google_event_id as string));
}

export async function upsertShow(show: ShowItem): Promise<WriteAction> {
  if (!show.start) throw new Error('Google Calendar gives no usable start date for it');
  return writeAction(
    await sql`
    INSERT INTO events (
      google_event_id, title, date, time, ends_at, venue, address, description, ticket_url, updated_at
    ) VALUES (
      ${show.key},
      ${show.title},
      ${show.start.date},
      ${show.start.time},
      ${show.endsAt},
      ${show.venue ?? null},
      ${show.address ?? null},
      ${show.description ?? null},
      ${show.ticketUrl ?? null},
      NOW()
    )
    ON CONFLICT (google_event_id)
    DO UPDATE SET
      title = EXCLUDED.title,
      date = EXCLUDED.date,
      time = EXCLUDED.time,
      ends_at = EXCLUDED.ends_at,
      venue = EXCLUDED.venue,
      address = EXCLUDED.address,
      description = EXCLUDED.description,
      ticket_url = EXCLUDED.ticket_url,
      updated_at = NOW()
    WHERE
      events.title IS DISTINCT FROM EXCLUDED.title OR
      events.date IS DISTINCT FROM EXCLUDED.date OR
      events.time IS DISTINCT FROM EXCLUDED.time OR
      events.ends_at IS DISTINCT FROM EXCLUDED.ends_at OR
      events.venue IS DISTINCT FROM EXCLUDED.venue OR
      events.address IS DISTINCT FROM EXCLUDED.address OR
      events.description IS DISTINCT FROM EXCLUDED.description OR
      events.ticket_url IS DISTINCT FROM EXCLUDED.ticket_url
    RETURNING (xmax = 0) AS inserted
  `
  );
}

export async function deleteShow(key: string): Promise<void> {
  await sql`DELETE FROM events WHERE google_event_id = ${key}`;
}

export async function listPhotoKeys(): Promise<Set<string>> {
  const rows = await sql`SELECT google_drive_id FROM photos`;
  return new Set(rows.map((r) => r.google_drive_id as string));
}

export async function upsertPhoto(photo: PhotoItem, asset: PhotoAsset): Promise<WriteAction> {
  return writeAction(
    await sql`
    INSERT INTO photos (
      google_drive_id, title, category, alt_text, optimized_url, width, height, order_index, updated_at
    ) VALUES (
      ${photo.key},
      ${photo.title},
      ${PHOTO_CATEGORY},
      ${photo.title},
      ${asset.url},
      ${asset.width},
      ${asset.height},
      ${photo.orderIndex},
      NOW()
    )
    ON CONFLICT (google_drive_id)
    DO UPDATE SET
      title = EXCLUDED.title,
      category = EXCLUDED.category,
      alt_text = EXCLUDED.alt_text,
      optimized_url = EXCLUDED.optimized_url,
      width = EXCLUDED.width,
      height = EXCLUDED.height,
      order_index = EXCLUDED.order_index,
      updated_at = NOW()
    WHERE
      photos.title IS DISTINCT FROM EXCLUDED.title OR
      photos.category IS DISTINCT FROM EXCLUDED.category OR
      photos.alt_text IS DISTINCT FROM EXCLUDED.alt_text OR
      photos.optimized_url IS DISTINCT FROM EXCLUDED.optimized_url OR
      photos.width IS DISTINCT FROM EXCLUDED.width OR
      photos.height IS DISTINCT FROM EXCLUDED.height OR
      photos.order_index IS DISTINCT FROM EXCLUDED.order_index
    RETURNING (xmax = 0) AS inserted
  `
  );
}

/**
 * Update the title, category and order of photos we already have, in one query
 * instead of one per photo (N+1). Their images are left alone, and rows with
 * nothing to change are skipped.
 * @returns How many photos changed
 */
export async function updatePhotoMetadata(photos: PhotoItem[]): Promise<number> {
  if (photos.length === 0) return 0;

  const rows = await sql`
    UPDATE photos SET
      title = data.title,
      category = ${PHOTO_CATEGORY},
      alt_text = data.title,
      order_index = data.order_index,
      updated_at = NOW()
    FROM UNNEST(
      ${photos.map((p) => p.key)}::text[],
      ${photos.map((p) => p.title)}::text[],
      ${photos.map((p) => p.orderIndex)}::int[]
    ) AS data(google_drive_id, title, order_index)
    WHERE photos.google_drive_id = data.google_drive_id AND (
      photos.title IS DISTINCT FROM data.title OR
      photos.category IS DISTINCT FROM ${PHOTO_CATEGORY} OR
      photos.alt_text IS DISTINCT FROM data.title OR
      photos.order_index IS DISTINCT FROM data.order_index
    )
    RETURNING photos.google_drive_id
  `;
  return rows.length;
}

/** @returns The deleted photo's image URL, or null if there was no such photo */
export async function deletePhoto(key: string): Promise<string | null> {
  const rows = await sql`DELETE FROM photos WHERE google_drive_id = ${key} RETURNING optimized_url`;
  return rows.length > 0 ? (rows[0].optimized_url as string) : null;
}

export async function listVideoKeys(): Promise<Set<string>> {
  const rows = await sql`SELECT youtube_url FROM videos`;
  return new Set(rows.map((r) => r.youtube_url as string));
}

export async function upsertVideo(video: VideoItem): Promise<WriteAction> {
  if (video.problem) throw new Error(video.problem);
  return writeAction(
    await sql`
    INSERT INTO videos (
      title, youtube_url, description, order_index, updated_at
    ) VALUES (
      ${video.title},
      ${video.key},
      ${video.description ?? null},
      ${video.orderIndex},
      NOW()
    )
    ON CONFLICT (youtube_url)
    DO UPDATE SET
      title = EXCLUDED.title,
      description = EXCLUDED.description,
      order_index = EXCLUDED.order_index,
      updated_at = NOW()
    WHERE
      videos.title IS DISTINCT FROM EXCLUDED.title OR
      videos.description IS DISTINCT FROM EXCLUDED.description OR
      videos.order_index IS DISTINCT FROM EXCLUDED.order_index
    RETURNING (xmax = 0) AS inserted
  `
  );
}

export async function deleteVideo(key: string): Promise<void> {
  await sql`DELETE FROM videos WHERE youtube_url = ${key}`;
}

export async function logRun(run: Pick<DbSyncLog, 'sync_type' | 'status' | 'message' | 'triggered_by'>): Promise<void> {
  await sql`
    INSERT INTO sync_log (sync_type, status, message, triggered_by)
    VALUES (${run.sync_type}, ${run.status}, ${run.message}, ${run.triggered_by})
  `;
}

/** Whether a run completed within the window. Failed runs don't count, so the next one can retry. */
export async function completedRunWithin(syncType: DbSyncLog['sync_type'], windowMs: number): Promise<boolean> {
  const rows = await sql`
    SELECT 1 FROM sync_log
    WHERE sync_type = ${syncType}
      AND status IN ('success', 'removals_held')
      AND synced_at > NOW() - make_interval(secs => ${windowMs / 1000})
    LIMIT 1
  `;
  return rows.length > 0;
}

interface LastRun {
  /** It failed, and an email about that has gone out */
  failureEmailed: boolean;
  /** It failed as a whole, and an email about that has gone out */
  runFailureEmailed: boolean;
  held: boolean;
}

/**
 * What the latest run already told us about. One that held removals and also
 * had a failed item is logged as 'error', so its message is checked for the hold.
 */
export async function lastRun(syncType: DbSyncLog['sync_type']): Promise<LastRun> {
  const rows = (await sql`
    SELECT status, message FROM sync_log
    WHERE sync_type = ${syncType}
    ORDER BY synced_at DESC, id DESC
    LIMIT 1
  `) as Pick<DbSyncLog, 'status' | 'message'>[];
  if (rows.length === 0) return { failureEmailed: false, runFailureEmailed: false, held: false };
  const { status, message } = rows[0];
  const runFailureEmailed = status === 'error' && (message?.includes(RUN_FAILURE_EMAILED) ?? false);
  return {
    failureEmailed: runFailureEmailed || (status === 'error' && (message?.includes(FAILURE_EMAILED) ?? false)),
    runFailureEmailed,
    held: status === 'removals_held' || (message?.includes(HELD_LABEL) ?? false),
  };
}
