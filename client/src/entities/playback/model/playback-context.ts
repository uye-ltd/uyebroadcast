import type { Track } from '@/entities/track/@x/playback';
import { createRequiredContext } from '@/shared/lib/react';

import type { Playback } from './playback';

export interface PlaybackControl extends Playback {
  readonly current: Track | null;
  /** Starts a track of a list; next and previous stay within that list. */
  readonly play: (queue: readonly Track[], index: number) => void;
  readonly setPlaying: (playing: boolean) => void;
  readonly step: (direction: 1 | -1) => void;
  readonly stop: () => void;
}

const { Provider, useValue } = createRequiredContext<PlaybackControl>('PlaybackContext');

export const PlaybackContextProvider = Provider;

/** The player of the application. */
export const usePlayback = useValue;
