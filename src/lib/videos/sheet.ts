import { checkHeadings, COLUMN } from './sheet-layout';
import { youtubeVideoId } from './youtube';

export interface SheetVideo {
  title: string;
  /** The YouTube link as typed */
  link: string;
  description?: string;
  /** Row number, counting from 1 as the sheet does */
  row: number;
  /** What needs fixing in the sheet before this video can be synced */
  problem?: string;
}

/** The videos in the sheet's rows, headings included, from top to bottom */
export function videosFromRows(rows: string[][]): SheetVideo[] {
  checkHeadings(rows[0]);

  return rows.slice(1).flatMap((cells, index) => {
    const cell = (column: number): string => cells[column]?.trim() ?? '';
    const title = cell(COLUMN.title);
    const link = cell(COLUMN.link);
    if (!title && !link) return [];

    const row = index + 2;
    let problem: string | undefined;
    if (!youtubeVideoId(link)) {
      problem = `Row ${row} of the Videos sheet has no usable YouTube link, so the site can't show it`;
    } else if (!title) {
      problem = `Row ${row} of the Videos sheet has no title`;
    }

    return {
      title: title || 'Untitled video',
      link,
      description: cell(COLUMN.description) || undefined,
      row,
      problem,
    };
  });
}
