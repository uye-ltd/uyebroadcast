import { useRef } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';

import type { EpisodeRef } from '@/entities/episode';
import { PlayButton } from '@/entities/playback';
import { TrackSummary } from '@/entities/track';
import type { Track } from '@/entities/track';
import { formatDuration } from '@/shared/lib/time';
import { Badge, Button, Icon, IconButton, Menu } from '@/shared/ui';

import type { TracklistItem } from '../model/tracklist';
import { useDraggableRow } from '../model/use-drag-and-drop';

import styles from './tracklist-editor.module.css';

export interface TracklistRowProps {
  readonly item: TracklistItem;
  readonly index: number;
  readonly queue: readonly Track[];
  readonly listId: string;
  /** Position of the first occurrence, if this is a repeat. */
  readonly repeatOf: number | null;
  readonly usedIn: readonly EpisodeRef[];
  readonly onMove: (from: number, to: number) => void;
  readonly onRemove: (index: number) => void;
}

/** Keys on the handle: arrows walk the list, with Alt they carry the track; Delete removes it. */
function handleKey(
  event: KeyboardEvent<HTMLElement>,
  { index, queue, onMove, onRemove }: TracklistRowProps,
): void {
  const targets: Partial<Record<string, number>> = {
    ArrowUp: index - 1,
    ArrowDown: index + 1,
    Home: 0,
    End: queue.length - 1,
  };
  const target = targets[event.key];
  if (event.key === 'Delete' || event.key === 'Backspace') {
    event.preventDefault();
    onRemove(index);
  } else if (target !== undefined) {
    event.preventDefault();
    if (event.altKey) {
      onMove(index, target);
    } else {
      const handles = event.currentTarget
        .closest('ol')
        ?.querySelectorAll<HTMLElement>('[data-handle]');
      handles?.[target]?.focus();
    }
  }
}

function Marks({ item, repeatOf, usedIn }: TracklistRowProps): ReactNode {
  const unknown = item.track.durationMs === null;
  if (repeatOf === null && usedIn.length === 0 && !unknown) {
    return null;
  }
  const names = usedIn.map((ref) => `${ref.programmeTitle} #${String(ref.number)}`).join(', ');
  return (
    <span className={styles.marks}>
      {unknown && <Badge tone="warning">No duration</Badge>}
      {repeatOf !== null && <Badge tone="info">Repeat of {repeatOf}</Badge>}
      {usedIn.length > 0 && (
        <span className={styles.used} title={names}>
          Also in {names}
        </span>
      )}
    </span>
  );
}

/** One place of the tracklist: handle, number, track, length, and keys. */
export function TracklistRow(props: TracklistRowProps): ReactNode {
  const { item, index, queue, listId, onMove, onRemove } = props;
  const { track } = item;
  const row = useRef<HTMLLIElement>(null);
  const handle = useRef<HTMLButtonElement>(null);
  const { edge, dragging } = useDraggableRow(row, handle, listId, index);
  return (
    <li ref={row} className={styles.row} data-edge={edge} data-dragging={dragging || undefined}>
      <button
        ref={handle}
        type="button"
        data-handle
        className={styles.handle}
        aria-label={`Reorder ${track.title}, position ${String(index + 1)} of ${String(queue.length)}`}
        aria-describedby={`${listId}-help`}
        onKeyDown={(event) => {
          handleKey(event, props);
        }}
      >
        <Icon name="grip" />
        <span className={styles.number}>{index + 1}</span>
      </button>
      <TrackSummary track={track}>
        <Marks {...props} />
      </TrackSummary>
      <span className={styles.duration}>
        {track.durationMs === null ? '–:––' : formatDuration(track.durationMs)}
      </span>
      <span className={styles.keys}>
        <PlayButton queue={queue} index={index} />
        <Menu
          trigger={
            <Button variant="quiet" size="sm" square aria-label={`Move ${track.title}`}>
              <Icon name="more" />
            </Button>
          }
          actions={[
            {
              label: 'Move up',
              disabled: index === 0,
              onSelect: () => {
                onMove(index, index - 1);
              },
            },
            {
              label: 'Move down',
              disabled: index === queue.length - 1,
              onSelect: () => {
                onMove(index, index + 1);
              },
            },
            {
              label: 'Move to the top',
              disabled: index === 0,
              onSelect: () => {
                onMove(index, 0);
              },
            },
            {
              label: 'Move to the end',
              disabled: index === queue.length - 1,
              onSelect: () => {
                onMove(index, queue.length - 1);
              },
            },
          ]}
        />
        <IconButton
          icon="close"
          variant="quiet"
          size="sm"
          label={`Remove ${track.title}`}
          onClick={() => {
            onRemove(index);
          }}
        />
      </span>
    </li>
  );
}
