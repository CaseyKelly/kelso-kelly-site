import { describe, it, expect } from 'vitest';
import { songs } from './songs';

function tally(key: 'decade' | 'category'): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const song of songs) counts[song[key]] = (counts[song[key]] ?? 0) + 1;
  return counts;
}

describe('songs data', () => {
  it('numbers the repertoire 1..N with no gaps or duplicates', () => {
    expect(songs.map((s) => s.number)).toEqual(songs.map((_, i) => i + 1));
  });

  it('matches the printed decade and category totals', () => {
    expect(songs).toHaveLength(111);
    expect(tally('decade')).toEqual({
      '1960s': 8,
      '1970s': 41,
      '1980s': 25,
      '1990s': 6,
      '2000s': 6,
      '2010s': 7,
      '2020s': 17,
      Traditional: 1,
    });
    expect(tally('category')).toEqual({
      Country: 28,
      'R&B / Soul': 18,
      'Soft Rock': 18,
      Pop: 17,
      Rock: 13,
      'Yacht Rock': 10,
      'Folk Rock': 6,
      "Children's": 1,
    });
  });

  it('puts 15 songs in each of the three sets', () => {
    for (const set of [1, 2, 3]) {
      expect(songs.filter((s) => s.set === set)).toHaveLength(15);
    }
  });
});
