import { blobPhotoAssets } from './blob-photo-assets';
import { googleSources } from './google-sources';
import { runContentSync, type ContentDefinition } from './run';
import * as store from './store';
import type {
  ContentType,
  PhotoAssets,
  PhotoItem,
  RunRequest,
  ShowItem,
  Sources,
  SyncResult,
  VideoItem,
} from './types';

export type * from './types';

export interface ContentSync {
  /**
   * Bring our copy of one content type into line with its Source. Never rejects:
   * failures are reported to Sentry, logged to sync_log and returned, and
   * emailed when runs of that type start failing.
   *
   * Only cron runs are throttled. An item that fails doesn't stop the rest, but
   * does fail the run. Removals that look like a misread Source are held until a
   * manual run releases them or the items reappear; a hold alone doesn't fail the run.
   */
  run(type: ContentType, request: RunRequest): Promise<SyncResult>;
}

interface Deps {
  sources?: Partial<Sources>;
  photoAssets?: PhotoAssets;
}

export function createContentSync(deps: Deps = {}): ContentSync {
  const sources = { ...googleSources, ...deps.sources };
  const photoAssets = deps.photoAssets ?? blobPhotoAssets;

  const shows: ContentDefinition<ShowItem> = {
    name: 'shows',
    logType: 'calendar',
    area: 'sync-calendar',
    pages: ['/schedule', '/'],
    syncRoute: '/api/sync-calendar',
    source: sources.shows,
    storedKeys: store.listShowKeys,
    write: store.upsertShow,
    remove: store.deleteShow,
  };

  const photos: ContentDefinition<PhotoItem> = {
    name: 'photos',
    logType: 'photos',
    area: 'sync-photos',
    pages: ['/media'],
    syncRoute: '/api/sync-photos',
    source: sources.photos,
    storedKeys: store.listPhotoKeys,
    updateStored: store.updatePhotoMetadata,
    async write(photo) {
      const asset = await photoAssets.store(photo);
      return asset === 'unsupported' ? asset : store.upsertPhoto(photo, asset);
    },
    async remove(key) {
      const url = await store.deletePhoto(key);
      if (!url) return;
      try {
        await photoAssets.remove(url);
      } catch (error) {
        // The photo is off the site; a leftover image shouldn't fail the run
        console.warn(`Could not delete the image for photo ${key}:`, error);
      }
    },
  };

  const videos: ContentDefinition<VideoItem> = {
    name: 'videos',
    logType: 'videos',
    area: 'sync-videos',
    pages: ['/media', '/'],
    syncRoute: '/api/sync-videos',
    source: sources.videos,
    storedKeys: store.listVideoKeys,
    write: store.upsertVideo,
    remove: store.deleteVideo,
  };

  const runs: Record<ContentType, (request: RunRequest) => Promise<SyncResult>> = {
    shows: (request) => runContentSync(shows, request),
    photos: (request) => runContentSync(photos, request),
    videos: (request) => runContentSync(videos, request),
  };

  return { run: (type, request) => runs[type](request) };
}

export const contentSync = createContentSync();
