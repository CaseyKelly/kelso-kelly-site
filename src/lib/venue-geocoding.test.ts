import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  geocodeCandidates,
  geocodeNewVenues,
  geocodeQuery,
  locationsByQuery,
  MAX_GEOCODES_PER_SYNC,
  queriesToGeocode,
} from './venue-geocoding';
import { getVenueLocations, upsertVenueLocation, type DbVenueLocation } from './db';

vi.mock('./db', () => ({
  getVenueLocations: vi.fn(),
  upsertVenueLocation: vi.fn(),
}));

const mockedGet = vi.mocked(getVenueLocations);
const mockedUpsert = vi.mocked(upsertVenueLocation);

const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const row = (query: string, lat: number | null, daysAgo = 0): DbVenueLocation => ({
  query,
  lat,
  lng: lat === null ? null : -105,
  geocoded_at: new Date(Date.now() - daysAgo * 86400000),
});

const event = (address: string) => ({ title: 'Show', date: '2026-12-05', venue: 'Venue', address });

beforeEach(() => {
  mockedGet.mockReset().mockResolvedValue([]);
  mockedUpsert.mockReset().mockResolvedValue(undefined);
});

describe('geocodeQuery', () => {
  it('asks Nominatim for one US result with an identifying User-Agent', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse([{ lat: '40.58', lon: '-105.08' }]));

    await expect(geocodeQuery('123 Main St, Fort Collins', fetchImpl)).resolves.toEqual({ lat: 40.58, lng: -105.08 });

    const [url, init] = fetchImpl.mock.calls[0];
    const parsed = new URL(url);
    expect(parsed.origin + parsed.pathname).toBe('https://nominatim.openstreetmap.org/search');
    expect(parsed.searchParams.get('q')).toBe('123 Main St, Fort Collins');
    expect(parsed.searchParams.get('countrycodes')).toBe('us');
    expect(parsed.searchParams.get('limit')).toBe('1');
    expect(init.headers['User-Agent']).toMatch(/KelsoKellyMusicSite/);
  });

  it('returns null when nothing matches', async () => {
    await expect(geocodeQuery('nowhere', vi.fn().mockResolvedValue(jsonResponse([])))).resolves.toBeNull();
  });

  it('throws when the request fails', async () => {
    await expect(geocodeQuery('x', vi.fn().mockResolvedValue(jsonResponse({}, 503)))).rejects.toThrow('503');
  });
});

describe('geocodeCandidates', () => {
  it('falls back from a venue-prefixed address to the street address, then the town', () => {
    expect(geocodeCandidates('Tesoro by Sweet Heart Wine, 253 Linden St, Fort Collins, CO 80524, USA')).toEqual([
      'Tesoro by Sweet Heart Wine, 253 Linden St, Fort Collins, CO 80524, USA',
      '253 Linden St, Fort Collins, CO 80524',
      'Fort Collins, CO 80524',
    ]);
  });

  it('skips duplicate candidates for a plain street address', () => {
    expect(geocodeCandidates('5500 W US-34, Loveland, CO 80537')).toEqual([
      '5500 W US-34, Loveland, CO 80537',
      'Loveland, CO 80537',
    ]);
  });

  it('only tries the query itself when there is no street number', () => {
    expect(geocodeCandidates('Old Town Square, Colorado')).toEqual(['Old Town Square, Colorado']);
    expect(geocodeCandidates('123 Main St')).toEqual(['123 Main St']);
  });
});

describe('locationsByQuery', () => {
  it('keeps only rows with coordinates', () => {
    const map = locationsByQuery([row('a', 40), row('b', null)]);
    expect([...map.keys()]).toEqual(['a']);
    expect(map.get('a')).toEqual({ lat: 40, lng: -105 });
  });
});

describe('queriesToGeocode', () => {
  it('skips cached results and recent misses, retries old misses, and de-duplicates', () => {
    const rows = [row('found', 40), row('recent miss', null, 2), row('old miss', null, 45)];
    const events = [event('found'), event('recent miss'), event('old miss'), event('new'), event('new')];
    expect(queriesToGeocode(events, rows, Date.now())).toEqual(['old miss', 'new']);
  });
});

describe('geocodeNewVenues', () => {
  const noSleep = vi.fn().mockResolvedValue(undefined);
  beforeEach(() => noSleep.mockClear());

  it('stores found and not-found results, and leaves failures for next time', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse([{ lat: '40.1', lon: '-105.1' }]))
      .mockResolvedValueOnce(jsonResponse([]))
      .mockRejectedValueOnce(new Error('network down'));

    const summary = await geocodeNewVenues([event('a'), event('b'), event('c')], { fetchImpl, sleep: noSleep });

    expect(summary).toEqual({ geocoded: 1, notFound: 1, failed: 1, remaining: 0 });
    expect(mockedUpsert).toHaveBeenCalledWith({ query: 'a', lat: 40.1, lng: -105.1 });
    expect(mockedUpsert).toHaveBeenCalledWith({ query: 'b', lat: null, lng: null });
    expect(mockedUpsert).toHaveBeenCalledTimes(2);
    // Spaced out between requests, not before the first.
    expect(noSleep).toHaveBeenCalledTimes(2);
  });

  it('tries the fallback lookups in turn, spacing every request, and caches under the original query', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse([]))
      .mockResolvedValueOnce(jsonResponse([{ lat: '40.5887', lon: '-105.0746' }]));
    const query = 'Tesoro, 253 Linden St, Fort Collins, CO 80524, USA';

    const summary = await geocodeNewVenues([event(query)], { fetchImpl, sleep: noSleep });

    expect(summary).toMatchObject({ geocoded: 1, notFound: 0 });
    expect(new URL(fetchImpl.mock.calls[1][0]).searchParams.get('q')).toBe('253 Linden St, Fort Collins, CO 80524');
    expect(noSleep).toHaveBeenCalledTimes(1);
    expect(mockedUpsert).toHaveBeenCalledWith({ query, lat: 40.5887, lng: -105.0746 });
  });

  it('geocodes at most MAX_GEOCODES_PER_SYNC per run', async () => {
    const fetchImpl = vi.fn().mockImplementation(async () => jsonResponse([{ lat: '40', lon: '-105' }]));
    const events = Array.from({ length: MAX_GEOCODES_PER_SYNC + 3 }, (_, i) => event(`addr ${i}`));

    const summary = await geocodeNewVenues(events, { fetchImpl, sleep: noSleep });

    expect(fetchImpl).toHaveBeenCalledTimes(MAX_GEOCODES_PER_SYNC);
    expect(summary).toMatchObject({ geocoded: MAX_GEOCODES_PER_SYNC, remaining: 3 });
  });

  it('does nothing and does not throw when the cache cannot be read', async () => {
    mockedGet.mockRejectedValue(new Error('db down'));
    const fetchImpl = vi.fn();

    await expect(geocodeNewVenues([event('a')], { fetchImpl })).resolves.toEqual({
      geocoded: 0,
      notFound: 0,
      failed: 0,
      remaining: 0,
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
