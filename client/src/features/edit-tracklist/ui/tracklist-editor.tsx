import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import type { TrackUsage } from '@/entities/episode';
import { Button, VisuallyHidden } from '@/shared/ui';

import { moveItem, repeatsOf } from '../model/tracklist';
import type { TracklistItem } from '../model/tracklist';
import { useDropMonitor } from '../model/use-drag-and-drop';

import { TracklistRow } from './tracklist-row';

import styles from './tracklist-editor.module.css';

export interface TracklistEditorProps {
  readonly items: readonly TracklistItem[];
  readonly onChange: (items: readonly TracklistItem[]) => void;
  /** Other places each track is used in. */
  readonly usage?: TrackUsage | undefined;
}

interface Removed {
  readonly item: TracklistItem;
  readonly index: number;
}

/** Ordered tracks: reorder by dragging or from the keyboard, remove with undo. */
export function TracklistEditor({ items, onChange, usage }: TracklistEditorProps): ReactNode {
  const listId = useId();
  const list = useRef<HTMLOListElement>(null);
  const [removed, setRemoved] = useState<readonly Removed[]>([]);
  const [message, setMessage] = useState('');
  // Row whose handle takes the focus after the list has changed under it.
  const [focus, setFocus] = useState<{ readonly index: number } | null>(null);
  const queue = items.map((item) => item.track);
  const repeats = repeatsOf(items);

  useEffect(() => {
    if (focus !== null) {
      list.current?.querySelectorAll<HTMLElement>('[data-handle]')[focus.index]?.focus();
    }
  }, [focus]);

  const move = (from: number, to: number): void => {
    const item = items[from];
    if (item === undefined || from === to || to < 0 || to >= items.length) {
      return;
    }
    onChange(moveItem(items, from, to));
    setMessage(
      `${item.track.title} moved to position ${String(to + 1)} of ${String(items.length)}`,
    );
    setFocus({ index: to });
  };
  const remove = (index: number): void => {
    const item = items[index];
    if (item !== undefined) {
      onChange(items.toSpliced(index, 1));
      setRemoved((stack) => [...stack, { item, index }]);
      setMessage(`${item.track.title} removed`);
      setFocus({ index: Math.min(index, items.length - 2) });
    }
  };
  const last = removed.at(-1);
  const undo = (): void => {
    if (last !== undefined) {
      const index = Math.min(last.index, items.length);
      onChange(items.toSpliced(index, 0, last.item));
      setRemoved((stack) => stack.slice(0, -1));
      setMessage(`${last.item.track.title} restored`);
      setFocus({ index });
    }
  };
  useDropMonitor(list, listId, move);

  return (
    <div className={styles.root}>
      <p id={`${listId}-help`} className={styles.help}>
        Drag a track by its number. From the keyboard: arrows choose, Alt and arrows move, Delete
        removes.
      </p>
      {items.length === 0 ? (
        <p className={styles.empty}>No tracks yet. Find them in the catalogue and add them.</p>
      ) : (
        <ol ref={list} className={styles.list} aria-label="Tracklist">
          {items.map((item, index) => (
            <TracklistRow
              key={item.id}
              item={item}
              index={index}
              queue={queue}
              listId={listId}
              repeatOf={repeats[index] ?? null}
              usedIn={usage?.get(item.track.key) ?? []}
              onMove={move}
              onRemove={remove}
            />
          ))}
        </ol>
      )}
      {last !== undefined && (
        <div className={styles.undo}>
          <span className={styles.undoText}>Removed {last.item.track.title}</span>
          <Button size="sm" onClick={undo}>
            Undo
          </Button>
        </div>
      )}
      <VisuallyHidden>
        <span aria-live="assertive">{message}</span>
      </VisuallyHidden>
    </div>
  );
}
