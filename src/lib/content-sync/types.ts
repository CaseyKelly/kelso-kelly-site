import type { SyncTrigger } from '@/lib/db';
import type { StoredStart } from '@/lib/shows/mountain-time';

export type ContentType = 'shows' | 'photos' | 'videos';

/** What a Source lists. `key` identifies the item in both the Source and our copy. */
export interface SourceItem {
  key: string;
  title: string;
}

export interface ShowItem extends SourceItem {
  /** Null if the Source gives no usable start, which makes writing the show fail */
  start: StoredStart | null;
  /** Null if the Source gives no end time */
  endsAt: Date | null;
  venue?: string;
  address?: string;
  description?: string;
  ticketUrl?: string;
}

export interface PhotoItem extends SourceItem {
  filename: string;
  mimeType: string;
  orderIndex: number;
}

/** Keyed by YouTube link */
export interface VideoItem extends SourceItem {
  description?: string;
  orderIndex: number;
  /** What needs fixing in the sheet first. Writing the video fails with this message. */
  problem?: string;
}

export interface ContentSource<Item extends SourceItem> {
  /** The whole listing. Rejects rather than return part of it, because anything missing gets removed. */
  list(): Promise<Item[]>;
}

export interface Sources {
  shows: ContentSource<ShowItem>;
  photos: ContentSource<PhotoItem>;
  videos: ContentSource<VideoItem>;
}

/** A photo's web-ready image */
export interface PhotoAsset {
  url: string;
  width: number;
  height: number;
}

export interface PhotoAssets {
  /** Make and host the web-ready image, or report that the file can't be decoded. Safe to repeat. */
  store(photo: PhotoItem): Promise<PhotoAsset | 'unsupported'>;
  remove(url: string): Promise<void>;
}

export type RunRequest =
  | { trigger: Exclude<SyncTrigger, 'manual'>; budgetMs?: number }
  | {
      trigger: 'manual';
      budgetMs?: number;
      /** Apply the removals the Removal guard would hold */
      releaseHeldRemovals?: boolean;
    };

export interface RunCounts {
  listed: number;
  created: number;
  updated: number;
  unchanged: number;
  removed: number;
  /** Removals the Removal guard stopped */
  held: number;
  failed: number;
  /** Photos that couldn't be decoded */
  unsupported: number;
  /** New photos left for the next run because the time budget ran out */
  deferred: number;
}

export interface SyncResult {
  /** False only when `outcome` is 'failed' */
  success: boolean;
  outcome: 'synced' | 'throttled' | 'removals_held' | 'failed';
  message: string;
  details: RunCounts;
}
