import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { denyUnlessAuthorized, type RouteSecret } from './route-access';

const SECRETS: RouteSecret[] = ['CRON_SECRET', 'WEBHOOK_SETUP_SECRET', 'REVALIDATE_SECRET'];

function makeRequest(authorization?: string, query = '') {
  return new Request(`http://localhost/api/example${query}`, { headers: authorization ? { authorization } : {} });
}

beforeEach(() => {
  for (const name of SECRETS) vi.stubEnv(name, `value-of-${name}`);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe.each(SECRETS)('denyUnlessAuthorized with %s', (name) => {
  it('lets a request with the matching bearer token through', () => {
    expect(denyUnlessAuthorized(makeRequest(`Bearer value-of-${name}`), name)).toBeNull();
  });

  it.each([
    ['no header', undefined],
    ['a wrong token', 'Bearer wrong'],
    ['the token without the Bearer scheme', `value-of-${name}`],
  ])('refuses %s', async (_case, authorization) => {
    const denied = denyUnlessAuthorized(makeRequest(authorization), name);
    expect(denied?.status).toBe(401);
    expect(await denied?.json()).toEqual({ error: 'Unauthorized' });
    expect(console.warn).not.toHaveBeenCalled();
  });

  it("refuses another route's secret", () => {
    const other = SECRETS.find((s) => s !== name);
    expect(denyUnlessAuthorized(makeRequest(`Bearer value-of-${other}`), name)?.status).toBe(401);
  });

  it.each([undefined, 'Bearer ', 'Bearer undefined'])(
    'refuses every request and warns when the secret is unset (authorization: %s)',
    (authorization) => {
      vi.stubEnv(name, undefined);
      expect(denyUnlessAuthorized(makeRequest(authorization), name)?.status).toBe(401);
      expect(console.warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(`${name} is not set`));
    }
  );
});

it('refuses a secret sent in the URL and keeps the query string out of the log', () => {
  vi.stubEnv('REVALIDATE_SECRET', '');
  expect(denyUnlessAuthorized(makeRequest(undefined, '?secret=hunter2'), 'REVALIDATE_SECRET')?.status).toBe(401);
  expect(console.warn).not.toHaveBeenCalledWith(expect.stringContaining('hunter2'));

  vi.stubEnv('REVALIDATE_SECRET', 'hunter2');
  expect(denyUnlessAuthorized(makeRequest(undefined, '?secret=hunter2'), 'REVALIDATE_SECRET')?.status).toBe(401);
});
