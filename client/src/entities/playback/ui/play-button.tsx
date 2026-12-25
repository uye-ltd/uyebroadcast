import type { ReactNode } from 'react';

import type { Track } from '@/entities/track/@x/playback';
import { Button, Icon, Tooltip } from '@/shared/ui';

import { usePlayback } from '../model/playback-context';

const NO_AUDIO = 'There is no audio for this track';

/** Plays or pauses a track of a list; disabled when the server has no audio for it. */
export function PlayButton({
  queue,
  index,
}: {
  readonly queue: readonly Track[];
  readonly index: number;
}): ReactNode {
  const playback = usePlayback();
  const track = queue[index];
  if (track === undefined) {
    return null;
  }
  const playing = playback.playing && playback.current?.key === track.key;
  const action = `${playing ? 'Pause' : 'Play'} ${track.title}`;
  return (
    <Tooltip content={track.playable ? action : NO_AUDIO}>
      <Button
        variant="quiet"
        size="sm"
        square
        aria-label={track.playable ? action : `${action}. ${NO_AUDIO}`}
        disabled={!track.playable}
        focusableWhenDisabled
        onClick={() => {
          if (playback.current?.key === track.key) {
            playback.setPlaying(!playback.playing);
          } else {
            playback.play(queue, index);
          }
        }}
      >
        <Icon name={playing ? 'pause' : 'play'} />
      </Button>
    </Tooltip>
  );
}
