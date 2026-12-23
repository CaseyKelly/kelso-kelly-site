import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fetchVideoRows, getSpreadsheetLastModified } from './google-sheets';

// Mocks the googleapis SDK itself (not just this module's wrapper functions)
// so a googleapis version bump that changes response shapes or error formats
// would actually be caught here.
const { mockValuesGet, mockDriveFilesGet } = vi.hoisted(() => ({
  mockValuesGet: vi.fn(),
  mockDriveFilesGet: vi.fn(),
}));

vi.mock('googleapis', () => ({
  google: {
    auth: {
      GoogleAuth: vi.fn().mockImplementation(function GoogleAuth() {
        return {};
      }),
    },
    sheets: vi.fn(() => ({ spreadsheets: { values: { get: mockValuesGet } } })),
    drive: vi.fn(() => ({ files: { get: mockDriveFilesGet } })),
  },
}));

describe('fetchVideoRows (against a mocked googleapis client)', () => {
  beforeEach(() => {
    mockValuesGet.mockReset();
  });

  it('returns every row, headings included', async () => {
    const values = [
      ['Title', 'YouTube URL'],
      ['Live at The Aggie', 'https://youtu.be/dQw4w9WgXcQ'],
    ];
    mockValuesGet.mockResolvedValue({ data: { values } });

    expect(await fetchVideoRows('sheet-1')).toEqual(values);
    expect(mockValuesGet).toHaveBeenCalledWith({ spreadsheetId: 'sheet-1', range: 'Videos!A:D' });
  });

  it('returns no rows for an empty sheet', async () => {
    mockValuesGet.mockResolvedValue({ data: {} });
    expect(await fetchVideoRows('sheet-1')).toEqual([]);
  });

  it('wraps and rethrows when the API call fails', async () => {
    mockValuesGet.mockRejectedValue(new Error('permission denied'));
    await expect(fetchVideoRows('sheet-1')).rejects.toThrow('permission denied');
  });
});

describe('getSpreadsheetLastModified (against a mocked googleapis client)', () => {
  beforeEach(() => {
    mockDriveFilesGet.mockReset();
  });

  it('returns the modifiedTime from a realistic Drive response', async () => {
    mockDriveFilesGet.mockResolvedValue({ data: { modifiedTime: '2026-08-11T12:00:00Z' } });
    expect(await getSpreadsheetLastModified('sheet-1')).toBe('2026-08-11T12:00:00Z');
  });

  it('returns null (rather than throwing) when the API call fails', async () => {
    mockDriveFilesGet.mockRejectedValue(new Error('boom'));
    expect(await getSpreadsheetLastModified('sheet-1')).toBeNull();
  });
});
