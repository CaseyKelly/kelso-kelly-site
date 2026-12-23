#!/usr/bin/env node

/**
 * Uploads new videos from a Google Drive folder to YouTube, then inserts
 * the resulting title + URL as row 3 of the Google Sheet that feeds the
 * site's existing video sync (see src/lib/content-sync/), so new
 * uploads appear right after the Featured video rather than at the bottom.
 *
 * Intended to run on a schedule via GitHub Actions (see
 * .github/workflows/sync-drive-videos-to-youtube.yml) rather than as a
 * Vercel serverless function, since video uploads can take far longer than
 * a function timeout allows.
 *
 * Required env vars:
 *   GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_PRIVATE_KEY  - Drive read + Sheet write
 *     (the service account needs Editor access on the Sheet, not just Viewer)
 *   GOOGLE_DRIVE_VIDEOS_FOLDER_ID  - Drive folder to watch for new videos
 *   GOOGLE_VIDEOS_SHEET_ID         - Sheet the site's video sync reads
 *   YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET, YOUTUBE_REFRESH_TOKEN
 *     - see scripts/get-youtube-refresh-token.js
 *   DATABASE_URL - tracks which Drive files are already uploaded, and which of
 *     those still need a row in the Sheet
 * Optional:
 *   YOUTUBE_PRIVACY_STATUS - 'public' | 'unlisted' | 'private' (default: 'unlisted')
 *   CRON_SECRET - same value as the Vercel env var; when set, the site's
 *     /api/sync-videos is called after any new sheet row so the video shows on
 *     the site right away instead of waiting for the 4-hourly Vercel cron
 *   SITE_URL - base URL for that call (default: https://www.kelsokellymusic.com)
 */

const { google } = require('googleapis');
const { neon } = require('@neondatabase/serverless');
const { ALL_ROWS_RANGE, checkHeadings, COLUMN, VIDEOS_TAB } = require('../src/lib/videos/sheet-layout.ts');
const { youtubeVideoId } = require('../src/lib/videos/youtube.ts');

const REQUIRED_ENV_VARS = [
  'GOOGLE_SERVICE_ACCOUNT_EMAIL',
  'GOOGLE_PRIVATE_KEY',
  'GOOGLE_DRIVE_VIDEOS_FOLDER_ID',
  'GOOGLE_VIDEOS_SHEET_ID',
  'YOUTUBE_CLIENT_ID',
  'YOUTUBE_CLIENT_SECRET',
  'YOUTUBE_REFRESH_TOKEN',
  'DATABASE_URL',
];

function getServiceAccountAuth(scopes) {
  return new google.auth.GoogleAuth({
    credentials: {
      client_email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
      private_key: process.env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, '\n'),
    },
    scopes,
  });
}

function getYoutubeAuth() {
  const oauth2Client = new google.auth.OAuth2(process.env.YOUTUBE_CLIENT_ID, process.env.YOUTUBE_CLIENT_SECRET);
  oauth2Client.setCredentials({ refresh_token: process.env.YOUTUBE_REFRESH_TOKEN });
  return oauth2Client;
}

function stripExtension(fileName) {
  return fileName.replace(/\.[^/.]+$/, '');
}

const NEW_VIDEO_ROW_INDEX = 2; // 0-indexed: row 3 (after the headings and the Featured video)

async function getSheetId(sheets, spreadsheetId, sheetName) {
  const { data } = await sheets.spreadsheets.get({ spreadsheetId });
  const sheet = data.sheets.find((s) => s.properties.title === sheetName);
  if (!sheet) {
    throw new Error(`Sheet tab "${sheetName}" not found`);
  }
  return sheet.properties.sheetId;
}

// Inserts a new row at NEW_VIDEO_ROW_INDEX (row 3), pushing existing rows down,
// so new uploads appear right after the Featured video rather than at the bottom.
// Google applies both requests or neither, so a failure can't leave an empty row.
async function insertVideoRow(sheets, spreadsheetId, sheetId, title, youtubeUrl) {
  const cells = [];
  cells[COLUMN.title] = { userEnteredValue: { stringValue: title } };
  cells[COLUMN.link] = { userEnteredValue: { stringValue: youtubeUrl } };

  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [
        {
          insertDimension: {
            range: {
              sheetId,
              dimension: 'ROWS',
              startIndex: NEW_VIDEO_ROW_INDEX,
              endIndex: NEW_VIDEO_ROW_INDEX + 1,
            },
            inheritFromBefore: false,
          },
        },
        {
          updateCells: {
            start: { sheetId, rowIndex: NEW_VIDEO_ROW_INDEX, columnIndex: 0 },
            rows: [{ values: cells }],
            fields: 'userEnteredValue',
          },
        },
      ],
    },
  });
}

/**
 * Uploads each video in the Drive folder that isn't on YouTube yet and gives it
 * a row in the Videos sheet. An upload is recorded before its row is added, so if
 * adding the row fails, the next run adds the row without uploading again.
 */
async function uploadNewVideos({ drive, youtube, sheets, sql, folderId, spreadsheetId, privacyStatus }) {
  // Before uploading anything, so a changed sheet can't leave a video on YouTube with no row
  const sheetId = await getSheetId(sheets, spreadsheetId, VIDEOS_TAB);
  const { data: sheet } = await sheets.spreadsheets.values.get({ spreadsheetId, range: ALL_ROWS_RANGE });
  const [headings, ...rows] = sheet.values ?? [];
  checkHeadings(headings);

  const idsInSheet = new Set(rows.map((row) => youtubeVideoId(row[COLUMN.link] ?? '')));
  let finishedCount = 0;

  async function finish(upload) {
    // Its row may be there already, if the last run stopped just after adding it
    if (!idsInSheet.has(upload.youtube_video_id)) {
      await insertVideoRow(sheets, spreadsheetId, sheetId, stripExtension(upload.drive_file_name), upload.youtube_url);
    }
    await sql`UPDATE youtube_uploads SET in_sheet = TRUE WHERE id = ${upload.id}`;
    finishedCount += 1;
    console.log(`"${upload.drive_file_name}" is in the Videos sheet`);
  }

  const unfinished = await sql`SELECT * FROM youtube_uploads WHERE NOT in_sheet ORDER BY id`;
  for (const upload of unfinished) await finish(upload);

  console.log('Listing video files in Drive folder...');
  const { data } = await drive.files.list({
    q: `'${folderId}' in parents and trashed = false and mimeType contains 'video/'`,
    fields: 'files(id, name, mimeType)',
    orderBy: 'createdTime',
    pageSize: 1000,
  });
  const files = data.files || [];
  console.log(`Found ${files.length} video file(s) in Drive folder`);

  let uploadedCount = 0;
  let skippedCount = 0;

  for (const file of files) {
    const existing = await sql`
      SELECT id FROM youtube_uploads WHERE drive_file_id = ${file.id}
    `;
    if (existing.length > 0) {
      skippedCount += 1;
      continue;
    }

    console.log(`Uploading "${file.name}" to YouTube...`);
    const driveStream = await drive.files.get({ fileId: file.id, alt: 'media' }, { responseType: 'stream' });

    const uploadResponse = await youtube.videos.insert({
      part: 'snippet,status',
      requestBody: {
        snippet: { title: stripExtension(file.name) },
        status: { privacyStatus },
      },
      media: { body: driveStream.data },
    });

    const videoId = uploadResponse.data.id;
    const youtubeUrl = `https://www.youtube.com/watch?v=${videoId}`;
    console.log(`Uploaded "${file.name}" -> ${youtubeUrl}`);

    const [upload] = await sql`
      INSERT INTO youtube_uploads (drive_file_id, drive_file_name, youtube_video_id, youtube_url, in_sheet)
      VALUES (${file.id}, ${file.name}, ${videoId}, ${youtubeUrl}, FALSE)
      RETURNING *
    `;
    uploadedCount += 1;

    await finish(upload);
  }

  console.log(
    `Done. Uploaded ${uploadedCount}, skipped ${skippedCount} already-uploaded file(s), put ${finishedCount} in the sheet.`
  );
  return { uploadedCount, finishedCount };
}

const DEFAULT_SITE_URL = 'https://www.kelsokellymusic.com';

// Asks the site to re-read the Videos sheet so new uploads appear immediately.
// Returns false (after logging why) if the site sync could not be triggered.
async function triggerSiteVideoSync() {
  if (!process.env.CRON_SECRET) {
    console.warn(
      'CRON_SECRET is not set, so the site was not refreshed; new videos will appear after the next 4-hourly sync.'
    );
    return true;
  }

  const siteUrl = (process.env.SITE_URL || DEFAULT_SITE_URL).replace(/\/+$/, '');
  const syncUrl = `${siteUrl}/api/sync-videos`;
  console.log(`Triggering site video sync at ${syncUrl}...`);
  try {
    const response = await fetch(syncUrl, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` },
    });
    const body = await response.text();
    if (!response.ok) {
      console.error(`Site video sync failed with HTTP ${response.status}: ${body}`);
      return false;
    }
    console.log(`Site video sync succeeded: ${body}`);
    return true;
  } catch (error) {
    console.error('Site video sync request failed:', error);
    return false;
  }
}

async function main() {
  const missing = REQUIRED_ENV_VARS.filter((key) => !process.env[key]);
  if (missing.length > 0) {
    throw new Error(`Missing required env vars: ${missing.join(', ')}`);
  }

  const sql = neon(process.env.DATABASE_URL);

  const drive = google.drive({
    version: 'v3',
    auth: getServiceAccountAuth(['https://www.googleapis.com/auth/drive.readonly']),
  });
  const sheets = google.sheets({
    version: 'v4',
    auth: getServiceAccountAuth(['https://www.googleapis.com/auth/spreadsheets']),
  });
  const youtube = google.youtube({ version: 'v3', auth: getYoutubeAuth() });

  console.log(
    process.env.CRON_SECRET
      ? 'Site refresh after upload: enabled (CRON_SECRET is set)'
      : 'Site refresh after upload: disabled (CRON_SECRET is not set)'
  );

  const { finishedCount } = await uploadNewVideos({
    drive,
    youtube,
    sheets,
    sql,
    folderId: process.env.GOOGLE_DRIVE_VIDEOS_FOLDER_ID,
    spreadsheetId: process.env.GOOGLE_VIDEOS_SHEET_ID,
    privacyStatus: process.env.YOUTUBE_PRIVACY_STATUS || 'unlisted',
  });

  // The uploads are already recorded, so a failed site sync only delays the
  // video until the next Vercel cron; still fail the job so it gets noticed.
  if (finishedCount > 0 && !(await triggerSiteVideoSync())) {
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error('Drive -> YouTube sync failed:', error);
    process.exit(1);
  });
}

module.exports = { uploadNewVideos };
