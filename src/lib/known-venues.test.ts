import { describe, expect, it } from 'vitest';
import { knownVenues } from '@/data/known-venues';
import { findKnownVenue } from './known-venues';

describe('findKnownVenue', () => {
  it.each([
    ['Cattywampus at The HUB at Centerra', 'The HUB at Centerra'],
    ['HUB at Centerra - Cattywampus Duo', 'The HUB at Centerra'],
    ['Cattywampus @the HUB', 'The HUB at Centerra'],
    ['Konstruct-Cattywampus Duo', 'Konstruct Brewing'],
    ['Timnath Beerworks', 'Timnath Beerwerks'],
    ['Peculier Ales - CW', 'Peculier Ales'],
    ['Cattywampus Duo Sweetheart Winery', 'Sweet Heart Winery'],
    ['Tesoro by Sweet Heart Winery', 'Tesoro by Sweet Heart Winery'],
    ['Trainwreck at the Glenn', 'The Glenn Bar & Grill'],
    ['Berthoud Farmer’s Market', 'Berthoud Farmers Market'],
    ['6 and 40 Brewery', '6 and 40 Brewery'],
  ])('finds the venue in "%s"', (title, name) => {
    expect(findKnownVenue(title)?.name).toBe(name);
  });

  it.each(['Night on the Town', 'Loveland Farmer’s Market', 'The Hubbard House', ''])(
    'finds nothing in "%s"',
    (title) => {
      expect(findKnownVenue(title)).toBeUndefined();
    }
  );

  it.each(knownVenues.flatMap(({ name, titleNames }) => titleNames.map((titleName) => [titleName, name])))(
    'matches "%s" to its own venue, not one listed earlier',
    (titleName, name) => {
      expect(findKnownVenue(titleName)?.name).toBe(name);
    }
  );

  it('never locates a private show', () => {
    expect(findKnownVenue('Private Party at Sweetheart Winery')).toBeUndefined();
  });

  it('gives no address for a venue with more than one branch', () => {
    expect(findKnownVenue('Peculier Ales')?.address).toBeUndefined();
  });
});
