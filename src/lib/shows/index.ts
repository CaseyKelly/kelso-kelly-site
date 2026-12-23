import { mountainDate } from './mountain-time';
import { toShow, type Show } from './show';
import * as store from './store';

export type { Show } from './show';
export { toCountdownShow } from './countdown';
export { buildIcs, directionsUrl, googleCalendarUrl, icsFilename, icsUrl } from './links';

/** Shows from today on in Mountain Time, earliest start first. Tonight's show stays here until midnight. */
export async function getUpcomingShows(): Promise<Show[]> {
  const rows = await store.listFrom(mountainDate());
  return rows.map(toShow).sort((a, b) => a.start.getTime() - b.start.getTime());
}

/** Shows before today in Mountain Time, latest start first */
export async function getPastShows(): Promise<Show[]> {
  const rows = await store.listBefore(mountainDate());
  return rows.map(toShow).sort((a, b) => b.start.getTime() - a.start.getTime());
}

export async function getShow(id: number): Promise<Show | null> {
  const row = await store.find(id);
  return row && toShow(row);
}
