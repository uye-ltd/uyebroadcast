import { useState } from 'react';
import type { ReactNode } from 'react';

import type { AiringDetail, Day } from '@/entities/day';
import { MAX_TRACKS, NOISE_LIMIT_MS, readinessProblem, totalDuration } from '@/entities/episode';
import { appendTracks, TracklistEditor } from '@/features/edit-tracklist';
import type { TracklistItem } from '@/features/edit-tracklist';
import { TrackPicker } from '@/features/search-catalogue';
import { useDraft, useReportUnsaved, useSaveKey } from '@/shared/lib/draft';
import {
  Button,
  ConflictNotice,
  DialogPane,
  DurationMeter,
  Notice,
  SegmentedControl,
  VisuallyHidden,
} from '@/shared/ui';

import styles from './airing-panel.module.css';

const PANES = [
  { value: 'tracklist', label: 'Tracklist' },
  { value: 'catalogue', label: 'Catalogue' },
] as const;

const keysOf = (items: readonly TracklistItem[]): readonly string[] =>
  items.map(({ track }) => track.key);
const same = (a: readonly TracklistItem[], b: readonly TracklistItem[]): boolean =>
  keysOf(a).join('\n') === keysOf(b).join('\n');

interface TracksViewProps {
  readonly airing: AiringDetail;
  readonly day: Day;
  /** Why something failed or can no longer be done. */
  readonly notices: ReactNode;
  readonly locked: boolean;
  readonly pending: boolean;
  /** Calls back once saved, when the edits are no longer needed. */
  readonly onSave: (
    keys: readonly string[],
    previous: readonly string[],
    onSaved: () => void,
  ) => void;
  readonly onBack: () => void;
  readonly onUnsaved: (discard: (() => void) | null) => void;
}

function useTracksDraft({ airing, day, locked, pending, onSave, onUnsaved }: TracksViewProps) {
  const server = appendTracks([], airing.tracks);
  const draft = useDraft(`draft:airing-tracks:${airing.id}`, server, day.version);
  // Other changes of the day do not matter here, only those of these very tracks.
  const conflict = draft.dirty && !same(draft.base, server);
  useReportUnsaved(draft.dirty, draft.discard, onUnsaved);
  const savable =
    draft.dirty && !conflict && !locked && !pending && draft.values.length <= MAX_TRACKS;
  const save = (): void => {
    if (savable) {
      onSave(keysOf(draft.values), keysOf(server), draft.discard);
    }
  };
  useSaveKey(save);
  return {
    draft,
    conflict,
    savable,
    save,
    keep: () => {
      draft.moveTo(server, day.version);
    },
  };
}

function Catalogue({
  items,
  onAdd,
}: {
  readonly items: readonly TracklistItem[];
  readonly onAdd: (update: (items: readonly TracklistItem[]) => readonly TracklistItem[]) => void;
}): ReactNode {
  const [announcement, setAnnouncement] = useState('');
  return (
    <section className={styles.catalogue} aria-label="Catalogue">
      <TrackPicker
        added={new Set(keysOf(items))}
        onAdd={(tracks) => {
          onAdd((current) => appendTracks(current, tracks));
          setAnnouncement(`Added: ${tracks.map(({ title }) => title).join(', ')}`);
        }}
      />
      <VisuallyHidden>
        <span aria-live="polite">{announcement}</span>
      </VisuallyHidden>
    </section>
  );
}

/** How the tracks fill the time, and what is wrong with them. */
function Verdict({
  items,
  slotMs,
}: {
  readonly items: readonly TracklistItem[];
  readonly slotMs: number;
}): ReactNode {
  const tracks = items.map(({ track }) => track);
  const problem = readinessProblem(tracks, slotMs);
  return (
    <>
      <DurationMeter
        label={`${String(items.length)} ${items.length === 1 ? 'track' : 'tracks'}`}
        totalMs={totalDuration(tracks)}
        slotMs={slotMs}
        toleranceMs={NOISE_LIMIT_MS}
      />
      {problem !== null && (
        <Notice tone="warning">{problem} The day does not go on air like this.</Notice>
      )}
      {items.length > MAX_TRACKS && (
        <Notice tone="danger">
          An airing holds at most {MAX_TRACKS} tracks. Remove some to save.
        </Notice>
      )}
    </>
  );
}

/** The tracks of one airing beside the catalogue; the episode does not change. */
export function TracksView(props: TracksViewProps): ReactNode {
  const { airing, notices, pending, onBack } = props;
  const { draft, conflict, savable, save, keep } = useTracksDraft(props);
  const [pane, setPane] = useState<(typeof PANES)[number]['value']>('tracklist');
  const items = draft.values;
  const change = (
    update: (current: readonly TracklistItem[]) => readonly TracklistItem[],
  ): void => {
    draft.change(update);
  };
  return (
    <DialogPane
      actions={
        <>
          {draft.dirty && <Button onClick={draft.discard}>Discard changes</Button>}
          <Button onClick={onBack}>Back</Button>
          <Button
            variant="primary"
            aria-keyshortcuts="Control+S Meta+S"
            disabled={!savable}
            onClick={save}
          >
            {pending ? 'Saving' : 'Save the tracks'}
          </Button>
        </>
      }
    >
      <div className={styles.split} data-pane={pane}>
        <div className={styles.switch}>
          <SegmentedControl label="Show" options={PANES} value={pane} onValueChange={setPane} />
        </div>
        <Catalogue items={items} onAdd={change} />
        <section className={styles.tracklist} aria-label="Tracklist of this airing">
          {notices}
          {conflict && <ConflictNotice onReload={draft.discard} onKeep={keep} />}
          {draft.restored && (
            <Notice>Changes that were not saved last time are back. Save or discard them.</Notice>
          )}
          <Verdict items={items} slotMs={airing.slotMs} />
          <TracklistEditor
            items={items}
            onChange={(next) => {
              change(() => next);
            }}
          />
        </section>
      </div>
    </DialogPane>
  );
}
