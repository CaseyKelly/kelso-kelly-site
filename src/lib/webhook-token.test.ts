import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { channelToken, isValidChannelToken } from './webhook-token';

const originalKey = process.env.GOOGLE_PRIVATE_KEY;

beforeEach(() => {
  process.env.GOOGLE_PRIVATE_KEY = 'test-private-key';
});

afterEach(() => {
  process.env.GOOGLE_PRIVATE_KEY = originalKey;
});

describe('channelToken', () => {
  it('is stable for a channel and differs between channels', () => {
    expect(channelToken('calendar-1')).toBe(channelToken('calendar-1'));
    expect(channelToken('calendar-1')).not.toBe(channelToken('calendar-2'));
  });

  it('fits within the 256 characters Google allows for a channel token', () => {
    expect(channelToken('drive-1').length).toBeLessThanOrEqual(256);
  });

  it('changes with the key, so it cannot be computed without the secret', () => {
    const token = channelToken('drive-1');
    process.env.GOOGLE_PRIVATE_KEY = 'another-key';
    expect(channelToken('drive-1')).not.toBe(token);
  });

  it('throws when GOOGLE_PRIVATE_KEY is not configured', () => {
    delete process.env.GOOGLE_PRIVATE_KEY;
    expect(() => channelToken('drive-1')).toThrow('GOOGLE_PRIVATE_KEY');
  });
});

describe('isValidChannelToken', () => {
  it('accepts the token we issued for that channel', () => {
    expect(isValidChannelToken('drive-1', channelToken('drive-1'))).toBe(true);
  });

  it("rejects another channel's token, a wrong token, or a missing value", () => {
    expect(isValidChannelToken('drive-1', channelToken('drive-2'))).toBe(false);
    expect(isValidChannelToken('drive-1', 'forged')).toBe(false);
    expect(isValidChannelToken('drive-1', null)).toBe(false);
    expect(isValidChannelToken(null, channelToken('drive-1'))).toBe(false);
  });

  it('rejects everything when GOOGLE_PRIVATE_KEY is not configured', () => {
    const token = channelToken('drive-1');
    delete process.env.GOOGLE_PRIVATE_KEY;
    expect(isValidChannelToken('drive-1', token)).toBe(false);
  });
});
