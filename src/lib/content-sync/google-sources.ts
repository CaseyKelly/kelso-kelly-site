import { fetchAllCalendarEvents } from '@/lib/google-calendar';
import { cleanFilenameForTitle, listImageFilesInFolder } from '@/lib/google-drive';
import { fetchVideosFromSheetWithThumbnails } from '@/lib/google-sheets';
import type { Sources } from './types';

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} not configured`);
  return value;
}

/** Production adapters: the show calendar, the photos folder and the Videos sheet */
export const googleSources: Sources = {
  shows: {
    async list() {
      const events = await fetchAllCalendarEvents();
      return events.map(({ id, ...show }) => ({ key: id, ...show }));
    },
  },
  photos: {
    async list() {
      const files = await listImageFilesInFolder(requireEnv('GOOGLE_DRIVE_PHOTOS_FOLDER_ID'));
      return files.map((file, orderIndex) => ({
        key: file.id,
        filename: file.name,
        mimeType: file.mimeType,
        title: cleanFilenameForTitle(file.name),
        orderIndex,
      }));
    },
  },
  videos: {
    async list() {
      const videos = await fetchVideosFromSheetWithThumbnails(requireEnv('GOOGLE_VIDEOS_SHEET_ID'));
      return videos.map(({ youtubeUrl, ...video }) => ({ key: youtubeUrl, ...video }));
    },
  },
};
