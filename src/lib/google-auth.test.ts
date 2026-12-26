import { describe, it, expect, vi } from 'vitest';
import { googleAuth } from './google-auth';

const { GoogleAuth } = vi.hoisted(() => ({ GoogleAuth: vi.fn(function GoogleAuth() {}) }));
vi.mock('googleapis', () => ({ google: { auth: { GoogleAuth } } }));

const ENV = { GOOGLE_SERVICE_ACCOUNT_EMAIL: 'robot@example.test', GOOGLE_PRIVATE_KEY: 'line one\\nline two' };

describe('googleAuth', () => {
  it('passes on the scopes and restores line breaks in the private key', () => {
    googleAuth(['scope-a'], ENV);

    expect(GoogleAuth).toHaveBeenCalledWith({
      credentials: { client_email: 'robot@example.test', private_key: 'line one\nline two' },
      scopes: ['scope-a'],
    });
  });

  it.each(['GOOGLE_SERVICE_ACCOUNT_EMAIL', 'GOOGLE_PRIVATE_KEY'])('throws when %s is missing', (name) => {
    expect(() => googleAuth(['scope-a'], { ...ENV, [name]: undefined })).toThrow(
      'Google service account credentials not configured'
    );
  });
});
