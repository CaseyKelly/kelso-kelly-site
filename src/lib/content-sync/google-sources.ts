import { fetchAllCalendarEvents } from '@/lib/google-calendar';
import { cleanFilenameForTitle, listImageFilesInFolder } from '@/lib/google-drive';
import { fetchVideoRows } from '@/lib/google-sheets';
import { findKnownVenue } from '@/lib/known-venues';
import { videosFromRows } from '@/lib/videos/sheet';
import type { ShowItem, Sources } from './types';

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} not configured`);
  return value;
}

/** Fill in a show's location from its title when the calendar event has none */
function withKnownVenue(show: ShowItem): ShowItem {
  if (show.venue) return show;
  const known = findKnownVenue(show.title);
  return known ? { ...show, venue: known.name, address: known.address } : show;
}

/** Production adapters: the show calendar, the photos folder and the Videos sheet */
export const googleSources: Sources = {
  shows: {
    async list() {
      const events = await fetchAllCalendarEvents();
      return events.map(({ id, ...show }) => withKnownVenue({ key: id, ...show }));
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
      const rows = await fetchVideoRows(requireEnv('GOOGLE_VIDEOS_SHEET_ID'));
      return videosFromRows(rows).map(({ link, row, ...video }) => ({ key: link, orderIndex: row, ...video }));
    },
  },
};
