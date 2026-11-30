import { toDateKey } from './event-links';

/**
 * Builds the data for the "Where Kelso plays" map on /schedule: shows grouped
 * by geocoded location, projected onto a flat map of Northern Colorado.
 */

export interface LatLng {
  lat: number;
  lng: number;
}

interface Bounds {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

export interface VenueMapEvent {
  title: string;
  date: string | Date;
  venue: string | null;
  address: string | null;
}

export interface VenuePin {
  /** The geocoder query, unique per pin. */
  key: string;
  name: string;
  address: string | null;
  showCount: number;
  upcomingCount: number;
  /** YYYY-MM-DD of the next upcoming show here, if any */
  nextShow: string | null;
  /** YYYY-MM-DD of the most recent past show here, if any */
  lastShow: string | null;
  /** Position on the map as percentages of its width and height. */
  x: number;
  y: number;
}

export interface MapLabel {
  name: string;
  x: number;
  y: number;
}

/**
 * One marker on the map: a venue, or several venues too close together to
 * tell apart at this scale (e.g. a few bars in the same downtown).
 */
export interface VenueCluster {
  key: string;
  /** Upcoming venues first, then by number of shows. */
  venues: VenuePin[];
  showCount: number;
  upcomingCount: number;
  x: number;
  y: number;
}

export interface VenueMapData {
  /** width / height of the map */
  aspect: number;
  /** Every mapped venue. */
  pins: VenuePin[];
  /** Markers to draw, with nearby venues merged. */
  clusters: VenueCluster[];
  towns: MapLabel[];
  /** x (percent) where the foothills of the Rockies rise, west of the Front Range towns. */
  foothillsX: number;
  /** Polyline of I-25 through the map, in percentage coordinates. */
  interstate: { x: number; y: number }[];
  /** Shows that couldn't be placed (not geocoded yet, or outside Colorado). */
  unmappedCount: number;
}

/** Reference towns drawn on the map so the pins have context. */
export const TOWNS: (LatLng & { name: string })[] = [
  { name: 'Fort Collins', lat: 40.5853, lng: -105.0844 },
  { name: 'Loveland', lat: 40.3978, lng: -105.075 },
  { name: 'Greeley', lat: 40.4233, lng: -104.7091 },
  { name: 'Windsor', lat: 40.4775, lng: -104.9014 },
  { name: 'Longmont', lat: 40.1672, lng: -105.1019 },
  { name: 'Boulder', lat: 40.015, lng: -105.2705 },
  { name: 'Estes Park', lat: 40.3772, lng: -105.5217 },
  { name: 'Wellington', lat: 40.7039, lng: -105.0086 },
  { name: 'Denver', lat: 39.7392, lng: -104.9903 },
];

/** Rough course of I-25 from Denver to the Wyoming line. */
const I25: LatLng[] = [
  { lat: 39.5, lng: -104.87 },
  { lat: 39.74, lng: -105.0 },
  { lat: 39.9, lng: -104.99 },
  { lat: 40.15, lng: -104.98 },
  { lat: 40.4, lng: -104.98 },
  { lat: 40.58, lng: -105.0 },
  { lat: 40.72, lng: -104.99 },
  { lat: 41.0, lng: -104.9 },
];

/** The area always shown, so a single pin still reads as "Northern Colorado". */
/** Rough longitude of the foothills along the Northern Front Range. */
const FOOTHILLS_LNG = -105.2;

const DEFAULT_BOUNDS: Bounds = { minLat: 40.0, maxLat: 40.72, minLng: -105.55, maxLng: -104.62 };

const COLORADO: Bounds = { minLat: 36.99, maxLat: 41.01, minLng: -109.06, maxLng: -102.04 };

/** Venues closer than this (in map-height percent) share a marker. */
const CLUSTER_DISTANCE = 4;

const MIN_ASPECT = 1.6;
const MAX_ASPECT = 2.2;

/** The geocoder lookup for an event: its street address, else its venue name in Colorado. */
export function venueLocationQuery(event: Pick<VenueMapEvent, 'venue' | 'address'>): string | null {
  const clean = (s: string | null): string => (s ?? '').replace(/\s+/g, ' ').trim();
  const address = clean(event.address);
  if (address) return address;
  const venue = clean(event.venue);
  return venue ? `${venue}, Colorado` : null;
}

function inside(point: LatLng, b: Bounds): boolean {
  return point.lat >= b.minLat && point.lat <= b.maxLat && point.lng >= b.minLng && point.lng <= b.maxLng;
}

/**
 * Bounds that contain the default area and every point, padded, then widened
 * or heightened so the map's aspect ratio stays within a sensible range.
 */
function fitBounds(points: LatLng[]): { bounds: Bounds; aspect: number } {
  const b: Bounds = { ...DEFAULT_BOUNDS };
  for (const p of points) {
    b.minLat = Math.min(b.minLat, p.lat);
    b.maxLat = Math.max(b.maxLat, p.lat);
    b.minLng = Math.min(b.minLng, p.lng);
    b.maxLng = Math.max(b.maxLng, p.lng);
  }
  const padLat = (b.maxLat - b.minLat) * 0.08;
  const padLng = (b.maxLng - b.minLng) * 0.08;
  b.minLat -= padLat;
  b.maxLat += padLat;
  b.minLng -= padLng;
  b.maxLng += padLng;

  // Equirectangular: a degree of longitude is cos(lat) as wide as a degree of latitude.
  const lngScale = Math.cos((((b.minLat + b.maxLat) / 2) * Math.PI) / 180);
  let width = (b.maxLng - b.minLng) * lngScale;
  let height = b.maxLat - b.minLat;
  if (width / height < MIN_ASPECT) {
    const extra = (height * MIN_ASPECT - width) / lngScale / 2;
    b.minLng -= extra;
    b.maxLng += extra;
    width = height * MIN_ASPECT;
  } else if (width / height > MAX_ASPECT) {
    const extra = (width / MAX_ASPECT - height) / 2;
    b.minLat -= extra;
    b.maxLat += extra;
    height = width / MAX_ASPECT;
  }
  return { bounds: b, aspect: width / height };
}

const byImportance = (a: VenuePin, b: VenuePin): number =>
  b.upcomingCount - a.upcomingCount || b.showCount - a.showCount || a.name.localeCompare(b.name);

/** Greedily merges venues near a bigger venue into its marker. */
function clusterPins(pins: VenuePin[], aspect: number): VenueCluster[] {
  const clusters: VenueCluster[] = [];
  for (const pin of [...pins].sort(byImportance)) {
    const near = clusters.find((c) => Math.hypot((c.x - pin.x) * aspect, c.y - pin.y) < CLUSTER_DISTANCE);
    if (near) {
      near.venues.push(pin);
      near.showCount += pin.showCount;
      near.upcomingCount += pin.upcomingCount;
    } else {
      clusters.push({
        key: pin.key,
        venues: [pin],
        showCount: pin.showCount,
        upcomingCount: pin.upcomingCount,
        x: pin.x,
        y: pin.y,
      });
    }
  }
  // Markers with upcoming shows last so they draw on top; then west to east for a stable order.
  return clusters.sort((a, b) => Number(a.upcomingCount > 0) - Number(b.upcomingCount > 0) || a.x - b.x);
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}

export function buildVenueMap(events: VenueMapEvent[], locations: Map<string, LatLng>, todayKey: string): VenueMapData {
  const groups = new Map<string, { location: LatLng; events: VenueMapEvent[] }>();
  let unmappedCount = 0;

  for (const event of events) {
    const key = venueLocationQuery(event);
    const location = key ? locations.get(key) : undefined;
    if (!key || !location || !inside(location, COLORADO)) {
      unmappedCount++;
      continue;
    }
    const group = groups.get(key) ?? { location, events: [] };
    group.events.push(event);
    groups.set(key, group);
  }

  const { bounds, aspect } = fitBounds([...groups.values()].map((g) => g.location));
  const project = (p: LatLng): { x: number; y: number } => ({
    x: round(((p.lng - bounds.minLng) / (bounds.maxLng - bounds.minLng)) * 100),
    y: round(((bounds.maxLat - p.lat) / (bounds.maxLat - bounds.minLat)) * 100),
  });

  const pins: VenuePin[] = [...groups.entries()].map(([key, { location, events: shows }]) => {
    const dates = shows.map((s) => toDateKey(s.date)).sort();
    const upcoming = dates.filter((d) => d >= todayKey);
    const past = dates.filter((d) => d < todayKey);
    const latest = shows.reduce((a, b) => (toDateKey(b.date) > toDateKey(a.date) ? b : a));
    return {
      key,
      name: latest.venue?.trim() || latest.title,
      address: latest.address?.trim() || null,
      showCount: shows.length,
      upcomingCount: upcoming.length,
      nextShow: upcoming[0] ?? null,
      lastShow: past.at(-1) ?? null,
      ...project(location),
    };
  });
  pins.sort(byImportance);

  return {
    aspect: round(aspect),
    pins,
    clusters: clusterPins(pins, aspect),
    towns: TOWNS.filter((t) => inside(t, bounds)).map((t) => ({ name: t.name, ...project(t) })),
    foothillsX: Math.max(0, project({ lat: 0, lng: FOOTHILLS_LNG }).x),
    interstate: I25.map(project),
    unmappedCount,
  };
}
