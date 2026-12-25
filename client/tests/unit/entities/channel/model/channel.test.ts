import { describe, expect, it } from 'vitest';

import { restartsStream } from '@/entities/channel';
import type { ChannelData } from '@/entities/channel';

const channel: ChannelData = {
  title: 'One',
  slug: 'one',
  color: 'blue',
  crossfadeSeconds: 5,
  tags: [],
  sortOrder: 1,
};

describe('what restarts the stream', () => {
  it('a new channel, a new slug, and crossfade on or off', () => {
    expect(restartsStream(null, channel)).toBe(true);
    expect(restartsStream(channel, { ...channel, slug: 'two' })).toBe(true);
    expect(restartsStream(channel, { ...channel, crossfadeSeconds: 0 })).toBe(true);
  });

  it('nothing else', () => {
    const other = { ...channel, title: 'Two', color: 'red' as const, tags: ['a'], sortOrder: 2 };
    expect(restartsStream(channel, { ...other, slug: '', crossfadeSeconds: 8 })).toBe(false);
  });
});
