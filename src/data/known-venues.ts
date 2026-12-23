/** Where Kelso regularly plays, for shows whose calendar event has no location. */
export interface KnownVenue {
  name: string;
  /** Left out when the venue has more than one branch, because the title doesn't say which. */
  address?: string;
  /** Ways the venue is written in show titles. Case and punctuation are ignored. */
  titleNames: string[];
}

/** The first match wins, so list a venue before any whose title name it contains. */
export const knownVenues: KnownVenue[] = [
  {
    name: 'The HUB at Centerra',
    address: '6402 Union Creek Dr, Loveland, CO 80538',
    titleNames: ['the hub', 'hub at centerra'],
  },
  {
    name: 'Konstruct Brewing',
    address: '3027 E Harmony Rd, Suite 2, Fort Collins, CO 80528',
    titleNames: ['konstruct'],
  },
  {
    name: 'Sylvan Dale Guest Ranch',
    address: '2939 N County Rd 31D, Loveland, CO 80538',
    titleNames: ['sylvan dale'],
  },
  // Timnath and Fort Collins
  { name: 'Timnath Beerwerks', titleNames: ['timnath beerwerks', 'timnath beerworks'] },
  // Windsor and Fort Collins
  { name: 'Peculier Ales', titleNames: ['peculier ales', 'peculiar ales'] },
  // Berthoud and Loveland
  { name: 'Berthoud Brewing', titleNames: ['berthoud brewing'] },
  {
    name: 'Tesoro by Sweet Heart Winery',
    address: '253 Linden St, Fort Collins, CO 80524',
    titleNames: ['tesoro'],
  },
  {
    name: 'Sweet Heart Winery',
    address: '5500 W US-34, Loveland, CO 80537',
    titleNames: ['sweet heart winery', 'sweetheart winery'],
  },
  {
    name: 'The Glenn Bar & Grill',
    address: '11140 Irma Dr, Northglenn, CO 80233',
    titleNames: ['the glenn'],
  },
  {
    name: 'To The Fives Taproom & Lounge',
    address: '423 N Cleveland Ave, Loveland, CO 80537',
    titleNames: ['to the fives'],
  },
  {
    name: 'Deli Works',
    address: '6001 S College Ave, Fort Collins, CO 80525',
    titleNames: ['deli works'],
  },
  {
    name: 'Berthoud Farmers Market',
    address: '200 N 7th St, Berthoud, CO 80513',
    titleNames: ["berthoud farmer's market", 'berthoud farmers market'],
  },
  {
    name: 'Verboten Brewing',
    address: '127 E 5th St, Loveland, CO 80537',
    titleNames: ['verboten'],
  },
  {
    name: 'Loveland Aleworks',
    address: '118 W 4th St, Loveland, CO 80537',
    titleNames: ['loveland aleworks', 'loveland ale works'],
  },
  {
    name: '6 and 40 Brewery',
    address: '883 Parfet St, Unit J, Lakewood, CO 80215',
    titleNames: ['6 and 40'],
  },
];
