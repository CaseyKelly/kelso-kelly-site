import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { triggerYoutubeSyncWorkflow } from './github-actions';

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.stubEnv('GITHUB_ACTIONS_TOKEN', 'test-token');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('triggerYoutubeSyncWorkflow', () => {
  it('dispatches the upload workflow on main', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await triggerYoutubeSyncWorkflow();

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      'https://api.github.com/repos/CaseyKelly/kelso-kelly-site/actions/workflows/sync-drive-videos-to-youtube.yml/dispatches'
    );
    expect(init).toMatchObject({ method: 'POST', headers: { Authorization: 'Bearer test-token' } });
    expect(JSON.parse(String(init?.body))).toEqual({ ref: 'main' });
  });

  it("throws GitHub's answer when it refuses", async () => {
    fetchMock.mockResolvedValue(new Response('Bad credentials', { status: 401 }));
    await expect(triggerYoutubeSyncWorkflow()).rejects.toThrow(
      'GitHub workflow dispatch failed (401): Bad credentials'
    );
  });

  it('throws without calling GitHub when the token is not set', async () => {
    vi.stubEnv('GITHUB_ACTIONS_TOKEN', '');
    await expect(triggerYoutubeSyncWorkflow()).rejects.toThrow('GITHUB_ACTIONS_TOKEN not configured');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
