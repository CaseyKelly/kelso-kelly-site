/**
 * How the Videos sheet is laid out: one video per row, under a row of headings.
 * The YouTube upload script loads this file straight into Node, so it can't
 * import anything.
 */

export const VIDEOS_TAB = 'Videos';

export const HEADINGS_RANGE = `${VIDEOS_TAB}!A1:D1`;

/** The headings and every video */
export const ALL_ROWS_RANGE = `${VIDEOS_TAB}!A:D`;

/** Positions in a row. Column C (Category) isn't used. */
export const COLUMN = { title: 0, link: 1, description: 3 };

const HEADINGS: [column: number, heading: string][] = [
  [COLUMN.title, 'Title'],
  [COLUMN.link, 'YouTube URL'],
  [COLUMN.description, 'Description'],
];

/** The title and link cells of a row, counting from 1 as the sheet does */
export const titleAndLinkRange = (row: number): string => `${VIDEOS_TAB}!A${row}:B${row}`;

/** Throws if a column we use isn't where we expect it, so nothing is read from or written to the wrong one */
export function checkHeadings(headings: string[] = []): void {
  for (const [column, expected] of HEADINGS) {
    const found = headings[column]?.trim() ?? '';
    if (found.toLowerCase() !== expected.toLowerCase()) {
      const letter = 'ABCD'[column];
      throw new Error(`Column ${letter} of the Videos sheet should be headed "${expected}" but says "${found}"`);
    }
  }
}
