import { google } from 'googleapis';
import { ALL_ROWS_RANGE } from './videos/sheet-layout';

// Initialize Google Sheets API with service account
function getSheetsClient() {
  if (!process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || !process.env.GOOGLE_PRIVATE_KEY) {
    throw new Error('Google service account credentials not configured');
  }

  const auth = new google.auth.GoogleAuth({
    credentials: {
      client_email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
      private_key: process.env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, '\n'),
    },
    scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'],
  });

  return google.sheets({ version: 'v4', auth });
}

/** Every row of the Videos sheet, headings included */
export async function fetchVideoRows(spreadsheetId: string): Promise<string[][]> {
  const sheets = getSheetsClient();

  try {
    const response = await sheets.spreadsheets.values.get({ spreadsheetId, range: ALL_ROWS_RANGE });
    return response.data.values ?? [];
  } catch (error) {
    console.error('Error fetching videos from Google Sheet:', error);
    throw new Error(`Failed to fetch videos from sheet: ${error}`);
  }
}

/**
 * Get the last modified time of a spreadsheet (for caching purposes)
 */
export async function getSpreadsheetLastModified(spreadsheetId: string): Promise<string | null> {
  const drive = google.drive({
    version: 'v3',
    auth: new google.auth.GoogleAuth({
      credentials: {
        client_email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL!,
        private_key: process.env.GOOGLE_PRIVATE_KEY!.replace(/\\n/g, '\n'),
      },
      scopes: ['https://www.googleapis.com/auth/drive.readonly'],
    }),
  });

  try {
    const response = await drive.files.get({
      fileId: spreadsheetId,
      fields: 'modifiedTime',
    });

    return response.data.modifiedTime || null;
  } catch (error) {
    console.error('Error getting spreadsheet modified time:', error);
    return null;
  }
}
