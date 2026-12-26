import { google } from 'googleapis';
import { googleAuth } from './google-auth';
import { ALL_ROWS_RANGE } from './videos/sheet-layout';

// Initialize Google Sheets API with service account
function getSheetsClient() {
  const auth = googleAuth(['https://www.googleapis.com/auth/spreadsheets.readonly']);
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
