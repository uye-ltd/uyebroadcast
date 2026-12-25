import { useState } from 'react';
import type { ReactNode } from 'react';

import type { Airing } from '@/entities/day';
import type { Programme } from '@/entities/programme';
import { EpisodeChoice } from '@/features/edit-day';
import type { Choice } from '@/features/edit-day';
import { formatMinutes } from '@/shared/lib/time';
import { Button, DialogPane, Notice } from '@/shared/ui';

import styles from './airing-panel.module.css';

/** The programme of the airing first, then the others of the same length. */
function candidates(airing: Airing, programmes: readonly Programme[]): readonly Programme[] {
  const minutes = airing.end - airing.start;
  const active = programmes.filter(({ archived }) => !archived);
  return [
    ...active.filter(({ id }) => id === airing.programmeId),
    ...active.filter(
      ({ id, durationMinutes }) => id !== airing.programmeId && durationMinutes === minutes,
    ),
  ];
}

/** Another episode for the time of an airing. */
export function ReplaceView({
  airing,
  programmes,
  airsAt,
  notices,
  locked,
  pending,
  onReplace,
  onBack,
}: {
  readonly airing: Airing;
  readonly programmes: readonly Programme[];
  readonly airsAt: (episodeId: string) => string | null;
  readonly notices: ReactNode;
  readonly locked: boolean;
  readonly pending: boolean;
  readonly onReplace: (episodeId: string) => void;
  readonly onBack: () => void;
}): ReactNode {
  const offered = candidates(airing, programmes);
  const [choice, setChoice] = useState<Choice>({
    programmeId: offered[0]?.id ?? null,
    episode: null,
  });
  const { episode } = choice;
  const minutes = airing.end - airing.start;
  return (
    <DialogPane
      actions={
        <>
          <Button onClick={onBack}>Back</Button>
          <Button
            variant="primary"
            disabled={episode === null || episode.id === airing.episodeId || locked || pending}
            onClick={() => {
              if (episode !== null) {
                onReplace(episode.id);
              }
            }}
          >
            {pending ? 'Replacing' : 'Replace'}
          </Button>
        </>
      }
    >
      <div className={styles.content}>
        {notices}
        <EpisodeChoice
          programmes={offered}
          choice={choice}
          minutes={minutes}
          hint={`Programmes of ${formatMinutes(minutes)}. The time stays the same.`}
          airsAt={(id) => (id === airing.episodeId ? 'In this slot now' : airsAt(id))}
          onChange={setChoice}
        />
        {airing.manual && (
          <Notice tone="warning">
            This airing was changed by hand. Tracks changed in it are lost, and this cannot be
            undone.
          </Notice>
        )}
      </div>
    </DialogPane>
  );
}
