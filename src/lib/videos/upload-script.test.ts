import { spawnSync } from 'node:child_process';
import { expect, it } from 'vitest';

it('the upload script can load the files it shares with the site in plain Node', () => {
  // With no env vars set, it stops at its own check, just after loading everything
  const env = {} as NodeJS.ProcessEnv;
  const { stderr } = spawnSync(process.execPath, ['scripts/sync-drive-videos-to-youtube.js'], {
    env,
    encoding: 'utf8',
  });
  expect(stderr).toContain('Missing required env vars');
});
