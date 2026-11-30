import { describe, it, expect } from 'vitest';
import { buildVenueMap, venueLocationQuery, type LatLng, type VenueMapEvent } from './venue-map';

const event = (overrides: Partial<VenueMapEvent>): VenueMapEvent => ({
  title: 'A show',
  date: '2026-06-01',
  venue: 'The Whiskey Barrel',
  address: '123 Main St, Fort Collins, CO',
  ...overrides,
});

const FORT_COLLINS: LatLng = { lat: 40.5853, lng: -105.0844 };
const GREELEY: LatLng = { lat: 40.4233, lng: -104.7091 };

describe('venueLocationQuery', () => {
  it('prefers the address, normalizing whitespace', () => {
    expect(venueLocationQuery({ venue: 'X', address: '  123  Main St,\nFort Collins ' })).toBe(
      '123 Main St, Fort Collins'
    );
  });

  it('falls back to the venue in Colorado, or null', () => {
    expect(venueLocationQuery({ venue: 'Old Town Square', address: null })).toBe('Old Town Square, Colorado');
    expect(venueLocationQuery({ venue: ' ', address: '' })).toBeNull();
  });
});

describe('buildVenueMap', () => {
  const locations = new Map<string, LatLng>([
    ['123 Main St, Fort Collins, CO', FORT_COLLINS],
    ['Greeley Hall, Colorado', GREELEY],
    ['Somewhere, TX', { lat: 30.27, lng: -97.74 }],
  ]);

  it('groups shows by location and summarizes past and upcoming dates', () => {
    const map = buildVenueMap(
      [
        event({ date: '2026-01-10' }),
        event({ date: '2026-12-20' }),
        event({ date: '2026-12-05' }),
        event({ date: '2025-03-01', venue: 'Old Name' }),
      ],
      locations,
      '2026-12-01'
    );

    expect(map.pins).toHaveLength(1);
    expect(map.pins[0]).toMatchObject({
      key: '123 Main St, Fort Collins, CO',
      name: 'The Whiskey Barrel', // from the most recent show
      showCount: 4,
      upcomingCount: 2,
      nextShow: '2026-12-05',
      lastShow: '2026-01-10',
    });
    expect(map.unmappedCount).toBe(0);
  });

  it('counts shows that are not geocoded or are outside Colorado as unmapped', () => {
    const map = buildVenueMap(
      [
        event({}),
        event({ address: 'Nowhere yet' }),
        event({ address: 'Somewhere, TX' }),
        event({ venue: null, address: null }),
      ],
      locations,
      '2026-12-01'
    );
    expect(map.pins).toHaveLength(1);
    expect(map.unmappedCount).toBe(3);
  });

  it('projects west-to-east and north-to-south into percentages inside the map', () => {
    const map = buildVenueMap(
      [event({}), event({ venue: 'Greeley Hall', address: null, date: '2027-01-01' })],
      locations,
      '2026-12-01'
    );
    const fc = map.pins.find((p) => p.key.startsWith('123'))!;
    const greeley = map.pins.find((p) => p.key.startsWith('Greeley'))!;
    expect(greeley.x).toBeGreaterThan(fc.x);
    expect(greeley.y).toBeGreaterThan(fc.y);
    for (const p of [...map.pins, ...map.towns]) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(100);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(100);
    }
    // Far apart, so each venue gets its own marker; upcoming ones draw last (on top).
    expect(map.clusters.map((c) => c.venues)).toHaveLength(2);
    expect(map.clusters.at(-1)?.venues).toEqual([greeley]);
    expect(map.towns.map((t) => t.name)).toEqual(expect.arrayContaining(['Fort Collins', 'Loveland', 'Boulder']));
    expect(map.aspect).toBeGreaterThanOrEqual(1.6);
    expect(map.aspect).toBeLessThanOrEqual(2.2);
    // Boulder sits right at the foot of the mountains.
    const boulder = map.towns.find((t) => t.name === 'Boulder')!;
    expect(Math.abs(map.foothillsX - boulder.x)).toBeLessThan(5);
  });

  it('widens the map to include a venue far from the default area', () => {
    const durango: LatLng = { lat: 37.2753, lng: -107.8801 };
    const map = buildVenueMap([event({ address: 'Durango' })], new Map([['Durango', durango]]), '2026-12-01');
    expect(map.pins).toHaveLength(1);
    const fortCollins = map.towns.find((t) => t.name === 'Fort Collins')!;
    // Southwest of everything else, and still inside the map.
    expect(map.pins[0].x).toBeLessThan(fortCollins.x);
    expect(map.pins[0].y).toBeGreaterThan(85);
    expect(map.pins[0].y).toBeLessThan(100);
    expect(map.pins[0].x).toBeGreaterThan(0);
    expect(map.aspect).toBeGreaterThanOrEqual(1.6);
  });

  it('merges venues too close together to tell apart into one marker', () => {
    const map = buildVenueMap(
      [
        event({ address: 'Old Town A', venue: 'A', date: '2026-01-01' }),
        event({ address: 'Old Town B', venue: 'B', date: '2026-12-10' }),
        event({ address: 'Old Town B', venue: 'B', date: '2025-12-10' }),
        event({ address: 'Greeley', venue: 'G', date: '2026-01-01' }),
      ],
      new Map([
        ['Old Town A', { lat: 40.5875, lng: -105.0763 }],
        ['Old Town B', { lat: 40.5856, lng: -105.077 }],
        ['Greeley', GREELEY],
      ]),
      '2026-12-01'
    );

    expect(map.pins).toHaveLength(3);
    expect(map.clusters).toHaveLength(2);
    const oldTown = map.clusters.find((c) => c.venues.length === 2)!;
    // The venue with an upcoming show leads, and anchors the marker.
    expect(oldTown.venues.map((v) => v.name)).toEqual(['B', 'A']);
    expect(oldTown).toMatchObject({ key: 'Old Town B', showCount: 3, upcomingCount: 1 });
    expect({ x: oldTown.x, y: oldTown.y }).toEqual({ x: oldTown.venues[0].x, y: oldTown.venues[0].y });
  });
});
