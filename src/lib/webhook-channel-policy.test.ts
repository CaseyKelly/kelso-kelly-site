import { describe, it, expect } from 'vitest';
import { channelTargetKey } from './webhook-channel-policy';

describe('channelTargetKey', () => {
  it('keys Drive channels by folder, so the photos and videos watches differ', () => {
    expect(channelTargetKey({ resource_type: 'drive', folder_id: 'photos' })).not.toBe(
      channelTargetKey({ resource_type: 'drive', folder_id: 'videos' })
    );
  });

  it('keys channels with no folder by resource type alone', () => {
    expect(channelTargetKey({ resource_type: 'calendar', folder_id: null })).toBe('calendar');
    expect(channelTargetKey({ resource_type: 'drive', folder_id: null })).toBe('drive');
  });
});
