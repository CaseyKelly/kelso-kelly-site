import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fetchVideoRows } from './google-sheets';

// Mocks the googleapis SDK itself (not just this module's wrapper functions)
// so a googleapis version bump that changes response shapes or error formats
// would actually be caught here.
const { mockValuesGet } = vi.hoisted(() => ({ mockValuesGet: vi.fn() }));

vi.mock('googleapis', () => ({
  google: {
    auth: {
      GoogleAuth: vi.fn().mockImplementation(function GoogleAuth() {
        return {};
      }),
    },
    sheets: vi.fn(() => ({ spreadsheets: { values: { get: mockValuesGet } } })),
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
