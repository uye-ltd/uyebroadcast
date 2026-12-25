import { useState } from 'react';
import type { ReactNode } from 'react';

import { IDLE, neighbour } from './playback';
import { PlaybackContextProvider } from './playback-context';
import type { PlaybackControl } from './playback-context';

/** Holds what is being played; one per application. */
export function PlaybackProvider({ children }: { readonly children: ReactNode }): ReactNode {
  const [playback, setPlayback] = useState(IDLE);
  const control: PlaybackControl = {
    ...playback,
    current: playback.queue[playback.index] ?? null,
    play: (queue, index) => {
      setPlayback({ queue, index, playing: true });
    },
    setPlaying: (playing) => {
      setPlayback((state) => ({ ...state, playing }));
    },
    step: (direction) => {
      setPlayback((state) => {
        const index = neighbour(state, direction);
        return index === null ? { ...state, playing: false } : { ...state, index, playing: true };
      });
    },
    stop: () => {
      setPlayback(IDLE);
    },
  };
  return <PlaybackContextProvider value={control}>{children}</PlaybackContextProvider>;
}
