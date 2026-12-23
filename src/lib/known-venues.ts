import { knownVenues, type KnownVenue } from '@/data/known-venues';

/** Lowercase words separated and surrounded by single spaces, so `includes` only matches whole words. */
function toPaddedWords(text: string): string {
  return ` ${text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()} `;
}

/** The known venue named in a show title. Private shows never match, so we don't publish a location for them that Kelso didn't enter. */
export function findKnownVenue(title: string): KnownVenue | undefined {
  const words = toPaddedWords(title);
  if (words.includes(' private ')) return undefined;
  return knownVenues.find((venue) => venue.titleNames.some((name) => words.includes(toPaddedWords(name))));
}
