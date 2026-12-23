import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sql } from '@/lib/db';
import { uploadNewVideos } from './sync-drive-videos-to-youtube';

const HEADINGS = ['Title', 'YouTube URL', 'Category', 'Description'];
const FEATURED = ['Cherry Bomb', 'https://www.youtube.com/watch?v=mU3chUyliH4'];
const link = (id: string): string => `https://www.youtube.com/watch?v=${id}`;

let files: { id: string; name: string }[];
let rows: string[][];
let insertRow: ReturnType<typeof vi.fn>;
let upload: ReturnType<typeof vi.fn>;

/** Runs the script's work against real Postgres and in-memory Drive, YouTube and Sheets */
function run(database: unknown = sql): Promise<{ uploadedCount: number; finishedCount: number }> {
  return uploadNewVideos({
    drive: {
      files: { list: async () => ({ data: { files } }), get: async () => ({ data: 'video bytes' }) },
    },
    youtube: { videos: { insert: upload } },
    sheets: {
      spreadsheets: {
        get: async () => ({ data: { sheets: [{ properties: { title: 'Videos', sheetId: 7 } }] } }),
        values: { get: async () => ({ data: { values: rows } }) },
        batchUpdate: insertRow,
      },
    },
    sql: database,
    folderId: 'folder-1',
    spreadsheetId: 'sheet-1',
    privacyStatus: 'unlisted',
  });
}

const uploads = () => sql`SELECT drive_file_id, youtube_video_id, in_sheet FROM youtube_uploads ORDER BY id`;

beforeEach(async () => {
  await sql`TRUNCATE youtube_uploads RESTART IDENTITY`;
  vi.spyOn(console, 'log').mockImplementation(() => {});
  files = [{ id: 'file-1', name: 'Rockies.mp4' }];
  rows = [HEADINGS, FEATURED];
  upload = vi.fn(async () => ({ data: { id: `video-id-0${upload.mock.calls.length}` } }));
  insertRow = vi.fn(async ({ requestBody }) => {
    const [{ insertDimension }, { updateCells }] = requestBody.requests;
    expect(updateCells.start).toEqual({ sheetId: 7, rowIndex: insertDimension.range.startIndex, columnIndex: 0 });
    expect(insertDimension.range.sheetId).toBe(7);
    expect(updateCells.fields).toBe('userEnteredValue');
    const cells = updateCells.rows[0].values as { userEnteredValue: { stringValue: string } }[];
    rows.splice(
      updateCells.start.rowIndex,
      0,
      cells.map((cell) => cell.userEnteredValue.stringValue)
    );
  });
});

describe('uploadNewVideos', () => {
  it('uploads a new video once and puts it just below the Featured video', async () => {
    rows.push(['Older', link('0V9vn2s0hm4')]);
    expect(await run()).toEqual({ uploadedCount: 1, finishedCount: 1 });
    expect(await run()).toEqual({ uploadedCount: 0, finishedCount: 0 });

    expect(upload).toHaveBeenCalledTimes(1);
    expect(rows.map(([title]) => title)).toEqual(['Title', 'Cherry Bomb', 'Rockies', 'Older']);
    expect(rows[2]).toEqual(['Rockies', link('video-id-01')]);
    expect(await uploads()).toEqual([{ drive_file_id: 'file-1', youtube_video_id: 'video-id-01', in_sheet: true }]);
  });

  it('adds only the missing row on the next run, even if the file has left Drive', async () => {
    insertRow.mockRejectedValueOnce(new Error('Sheets is down'));
    await expect(run()).rejects.toThrow('Sheets is down');
    expect(await uploads()).toMatchObject([{ in_sheet: false }]);

    files = [];
    expect(await run()).toEqual({ uploadedCount: 0, finishedCount: 1 });
    expect(upload).toHaveBeenCalledTimes(1);
    expect(rows[2]).toEqual(['Rockies', link('video-id-01')]);
    expect(await uploads()).toMatchObject([{ in_sheet: true }]);
  });

  it('does not add a second row when the last run stopped just after adding it', async () => {
    await sql`
      INSERT INTO youtube_uploads (drive_file_id, drive_file_name, youtube_video_id, youtube_url, in_sheet)
      VALUES ('file-1', 'Rockies.mp4', 'video-id-01', ${link('video-id-01')}, FALSE)
    `;
    rows.push(['Rockies', 'https://youtu.be/video-id-01']);

    expect(await run()).toEqual({ uploadedCount: 0, finishedCount: 1 });
    expect(insertRow).not.toHaveBeenCalled();
    expect(await uploads()).toMatchObject([{ in_sheet: true }]);
  });

  it('treats uploads recorded before in_sheet existed as finished', async () => {
    await sql`
      INSERT INTO youtube_uploads (drive_file_id, drive_file_name, youtube_video_id, youtube_url)
      VALUES ('file-1', 'Rockies.mp4', 'video-id-01', ${link('video-id-01')})
    `;
    expect(await run()).toEqual({ uploadedCount: 0, finishedCount: 0 });
  });

  it('uploads nothing when a column of the sheet has moved', async () => {
    rows = [['YouTube URL', 'Title', '', 'Description']];
    await expect(run()).rejects.toThrow('should be headed "Title"');
    expect(upload).not.toHaveBeenCalled();
  });

  it('uploads nothing when the database is down or not migrated yet', async () => {
    const broken = async (): Promise<never> => {
      throw new Error('column "in_sheet" does not exist');
    };
    await expect(run(broken)).rejects.toThrow('in_sheet');
    expect(upload).not.toHaveBeenCalled();
  });
});
