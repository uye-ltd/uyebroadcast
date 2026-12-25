import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { neighbour, useAudioSource, usePlayback } from '@/entities/playback';
import { sessionQueries, useSessionRepository } from '@/entities/session';
import { artistLine } from '@/entities/track';
import { formatDuration } from '@/shared/lib/time';
import { CoverImage, IconButton } from '@/shared/ui';

import styles from './player-bar.module.css';

interface Position {
  readonly at: number;
  readonly length: number;
}

const START: Position = { at: 0, length: 0 };

/** The one audio element of the application, driven by the playback store. */
function useAudio() {
  const playback = usePlayback();
  const source = useAudioSource();
  const client = useQueryClient();
  const session = useSessionRepository();
  const audio = useRef<HTMLAudioElement>(null);
  const [position, setPosition] = useState(START);
  const [failed, setFailed] = useState<string | null>(null);
  const url = playback.current === null ? null : source(playback.current.key);
  const { playing, setPlaying } = playback;

  const stop = useEffectEvent(() => {
    setPlaying(false);
  });

  useEffect(() => {
    const element = audio.current;
    if (element === null || url === null) {
      return;
    }
    if (playing) {
      // A refused or interrupted start; the `error` and `pause` events report it.
      element.play().catch(() => undefined);
    } else {
      element.pause();
    }
  }, [url, playing]);

  // Leaving the frame, as on sign-out, must not resume by itself on return.
  useEffect(() => stop, []);

  const fail = (): void => {
    setFailed(url);
    setPlaying(false);
    // The element does not tell why; an ended session is the likely reason worth finding out.
    void client.invalidateQueries(sessionQueries.me(session));
  };
  return {
    playback,
    audio,
    url,
    position: url === null ? START : position,
    setPosition,
    failed: failed !== null && failed === url,
    fail,
  };
}

/** Player under the page: appears once a track has been started. */
export function PlayerBar(): ReactNode {
  const { playback, audio, url, position, setPosition, failed, fail } = useAudio();
  const { current, playing } = playback;
  return (
    <>
      {/* eslint-disable-next-line jsx-a11y/media-has-caption -- music has no captions to offer */}
      <audio
        ref={audio}
        aria-label="Player audio"
        src={url ?? undefined}
        preload="metadata"
        onPlay={() => {
          playback.setPlaying(true);
        }}
        onPause={(event) => {
          if (!event.currentTarget.ended) {
            playback.setPlaying(false);
          }
        }}
        onEnded={() => {
          playback.step(1);
        }}
        onError={fail}
        onTimeUpdate={(event) => {
          const { currentTime, duration } = event.currentTarget;
          setPosition({ at: currentTime, length: Number.isFinite(duration) ? duration : 0 });
        }}
      />
      {current !== null && (
        <section className={styles.bar} aria-label="Player">
          <div className={styles.keys}>
            <IconButton
              icon="previous"
              label="Previous track"
              disabled={neighbour(playback, -1) === null}
              onClick={() => {
                playback.step(-1);
              }}
            />
            <IconButton
              icon={playing ? 'pause' : 'play'}
              label={playing ? 'Pause' : 'Play'}
              onClick={() => {
                playback.setPlaying(!playing);
              }}
            />
            <IconButton
              icon="next"
              label="Next track"
              disabled={neighbour(playback, 1) === null}
              onClick={() => {
                playback.step(1);
              }}
            />
          </div>
          <div className={styles.track}>
            <CoverImage src={current.coverUrl} />
            <span className={styles.name}>
              <span className={styles.title}>{current.title}</span>
              <span className={styles.artists} role={failed ? 'alert' : undefined}>
                {failed ? 'Could not play this track' : artistLine(current.artists)}
              </span>
            </span>
          </div>
          <div className={styles.seek}>
            <span>{formatDuration(position.at * 1000)}</span>
            <input
              type="range"
              className={styles.range}
              aria-label="Seek"
              aria-valuetext={`${formatDuration(position.at * 1000)} of ${formatDuration(position.length * 1000)}`}
              min={0}
              max={position.length || 1}
              step={1}
              value={position.at}
              onChange={(event) => {
                if (audio.current !== null) {
                  audio.current.currentTime = Number(event.target.value);
                  setPosition({ ...position, at: Number(event.target.value) });
                }
              }}
            />
            <span>{formatDuration(position.length * 1000)}</span>
          </div>
          <IconButton icon="close" variant="quiet" label="Close player" onClick={playback.stop} />
        </section>
      )}
    </>
  );
}
