import { getVenueLocations, upsertVenueLocation, type DbVenueLocation } from './db';
import { venueLocationQuery, type LatLng, type VenueMapEvent } from './venue-map';

/**
 * Geocodes show locations for the venue map with OpenStreetMap Nominatim
 * (https://operations.osmfoundation.org/policies/nominatim/): at most one
 * request a second, an identifying User-Agent, and results cached in the
 * venue_locations table so each address is looked up once.
 */

const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
const USER_AGENT = 'KelsoKellyMusicSite/1.0 (+https://www.kelsokellymusic.com)';

/** Cap per sync so a calendar sync never spends more than a few seconds geocoding. */
export const MAX_GEOCODES_PER_SYNC = 5;
const REQUEST_SPACING_MS = 1100;
/** How long before an address the geocoder couldn't find is tried again. */
const RETRY_NOT_FOUND_MS = 30 * 24 * 60 * 60 * 1000;

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * Looks up one place. Returns null when the geocoder has no match, and throws
 * when the request itself fails (so the caller can retry on a later sync).
 */
export async function geocodeQuery(query: string, fetchImpl: FetchLike = fetch): Promise<LatLng | null> {
  const params = new URLSearchParams({ q: query, format: 'jsonv2', limit: '1', countrycodes: 'us' });
  const response = await fetchImpl(`${NOMINATIM_URL}?${params.toString()}`, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error(`Geocoder returned ${response.status}`);
  const results = (await response.json()) as { lat?: string; lon?: string }[];
  const lat = Number(results[0]?.lat);
  const lng = Number(results[0]?.lon);
  return Number.isFinite(lat) && Number.isFinite(lng) && results[0] ? { lat, lng } : null;
}

/** Found locations keyed by query, for buildVenueMap(). */
export function locationsByQuery(rows: DbVenueLocation[]): Map<string, LatLng> {
  return new Map(
    rows.filter((r) => r.lat !== null && r.lng !== null).map((r) => [r.query, { lat: r.lat!, lng: r.lng! }])
  );
}

/** Queries for these events that have no cached result, or a stale "not found". */
export function queriesToGeocode(events: VenueMapEvent[], rows: DbVenueLocation[], nowMs: number): string[] {
  const settled = new Set(
    rows
      .filter((r) => r.lat !== null || nowMs - new Date(r.geocoded_at).getTime() < RETRY_NOT_FOUND_MS)
      .map((r) => r.query)
  );
  const queries = events.map(venueLocationQuery).filter((q): q is string => q !== null && !settled.has(q));
  return [...new Set(queries)];
}

export interface GeocodeSummary {
  geocoded: number;
  notFound: number;
  failed: number;
  remaining: number;
}

/**
 * Geocodes up to MAX_GEOCODES_PER_SYNC new show locations. Never throws: a
 * geocoder outage just leaves the addresses for the next sync.
 */
export async function geocodeNewVenues(
  events: VenueMapEvent[],
  options: { fetchImpl?: FetchLike; sleep?: (ms: number) => Promise<void> } = {}
): Promise<GeocodeSummary> {
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const summary: GeocodeSummary = { geocoded: 0, notFound: 0, failed: 0, remaining: 0 };

  let pending: string[];
  try {
    pending = queriesToGeocode(events, await getVenueLocations(), Date.now());
  } catch (error) {
    console.warn('Skipping venue geocoding, could not read venue_locations:', error);
    return summary;
  }

  const batch = pending.slice(0, MAX_GEOCODES_PER_SYNC);
  summary.remaining = pending.length - batch.length;

  for (const [i, query] of batch.entries()) {
    if (i > 0) await sleep(REQUEST_SPACING_MS);
    try {
      const location = await geocodeQuery(query, options.fetchImpl);
      await upsertVenueLocation({ query, lat: location?.lat ?? null, lng: location?.lng ?? null });
      if (location) summary.geocoded++;
      else summary.notFound++;
    } catch (error) {
      summary.failed++;
      console.warn(`Could not geocode "${query}":`, error);
    }
  }
  return summary;
}
