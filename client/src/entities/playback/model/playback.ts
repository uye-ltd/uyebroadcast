import type { Track } from '@/entities/track/@x/playback';

/** What the player was started from and where it is in it. */
export interface Playback {
  readonly queue: readonly Track[];
  readonly index: number;
  readonly playing: boolean;
}

export const IDLE: Playback = { queue: [], index: 0, playing: false };

/** The next playable position in `direction`, or `null` at the end of the queue. */
export function neighbour(playback: Playback, direction: 1 | -1): number | null {
  const { queue, index } = playback;
  for (let at = index + direction; at >= 0 && at < queue.length; at += direction) {
    if (queue[at]?.playable === true) {
      return at;
    }
  }
  return null;
}
