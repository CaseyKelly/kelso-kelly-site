import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as Sentry from '@sentry/nextjs';
import { reportError } from './report-error';

vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
}));

const mockedCapture = vi.mocked(Sentry.captureException);

beforeEach(() => {
  mockedCapture.mockReset();
});

describe('reportError', () => {
  it('captures the error with the area tag, extra tags, and extra data', () => {
    const error = new Error('boom');
    reportError(error, { area: 'sync-photos', tags: { trigger: 'webhook' }, extra: { fileId: 'abc' } });

    expect(mockedCapture).toHaveBeenCalledWith(error, {
      tags: { area: 'sync-photos', trigger: 'webhook' },
      extra: { fileId: 'abc' },
    });
  });

  it('works with only an area', () => {
    reportError('string error', { area: 'contact' });
    expect(mockedCapture).toHaveBeenCalledWith('string error', { tags: { area: 'contact' }, extra: undefined });
  });
});
