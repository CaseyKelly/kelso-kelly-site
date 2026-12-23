import { describe, expect, it } from 'vitest';
import { videosFromRows } from './sheet';

const HEADINGS = ['Title', 'YouTube URL', 'Category ', 'Description', 'Order'];
const LINK = 'https://youtu.be/dQw4w9WgXcQ';

describe('videosFromRows', () => {
  it('reads each video with its row number, ignoring the Category and Order columns', () => {
    const rows = [HEADINGS, [' First ', ` ${LINK} `, 'live', ' Full set ', '9'], [], ['Second', LINK]];
    expect(videosFromRows(rows)).toEqual([
      { title: 'First', link: LINK, description: 'Full set', row: 2 },
      { title: 'Second', link: LINK, row: 4 },
    ]);
  });

  it.each([
    [['No link'], 'No link', "Row 2 of the Videos sheet has no usable YouTube link, so the site can't show it"],
    [['Vimeo', 'https://vimeo.com/1'], 'Vimeo', expect.stringContaining('no usable YouTube link')],
    [['', LINK], 'Untitled video', 'Row 2 of the Videos sheet has no title'],
  ])('says what is wrong with %o', (cells, title, problem) => {
    expect(videosFromRows([HEADINGS, cells])).toMatchObject([{ title, problem }]);
  });

  it('accepts headings in any case', () => {
    expect(videosFromRows([['title', 'youtube url', '', 'DESCRIPTION']])).toEqual([]);
  });

  it.each([
    ['the sheet is empty', [], 'Column A of the Videos sheet should be headed "Title" but says ""'],
    ['columns have moved', [['YouTube URL', 'Title', '', 'Description']], 'Column A'],
    ['a column is renamed', [['Title', 'Link', '', 'Description']], 'headed "YouTube URL" but says "Link"'],
    ['the headings are missing', [['Rockies', LINK]], 'but says "Rockies"'],
  ])('refuses to read the sheet when %s', (_, rows, message) => {
    expect(() => videosFromRows(rows)).toThrow(message);
  });
});
