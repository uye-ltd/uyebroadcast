import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { ReactNode } from 'react';

import {
  episodeQueries,
  EpisodeStatusBadge,
  MAX_TRACKS,
  useEpisodeRepository,
} from '@/entities/episode';
import type { Episode } from '@/entities/episode';
import { appendTracks } from '@/features/edit-tracklist';
import { TrackPicker } from '@/features/search-catalogue';
import { getErrorMessage } from '@/shared/api';
import { useDraft, useReportUnsaved, useSaveKey } from '@/shared/lib/draft';
import {
  ErrorState,
  Page,
  SaveActions,
  SegmentedControl,
  Spinner,
  VisuallyHidden,
} from '@/shared/ui';

import { keysOf, problemOf, valuesOf } from '../model/episode-draft';
import type { EpisodeValues } from '../model/episode-draft';
import { useSaveEpisode } from '../model/use-save-episode';

import { EpisodeNotices } from './episode-notices';
import { TracklistPane } from './tracklist-pane';

import styles from './episode-editor.module.css';

export interface EpisodeEditorProps {
  readonly episodeId: string;
  /** Draws the link back to the programme. */
  readonly renderProgrammeLink: (programme: {
    readonly id: string;
    readonly title: string;
  }) => ReactNode;
  readonly onUnsaved: (discard: (() => void) | null) => void;
}

const PANES = [
  { value: 'tracklist', label: 'Tracklist' },
  { value: 'catalogue', label: 'Catalogue' },
] as const;

type Pane = (typeof PANES)[number]['value'];

const titleOf = (episode: Episode): string =>
  episode.title === null
    ? `Episode ${String(episode.number)}`
    : `#${String(episode.number)} ${episode.title}`;

function useEpisodeForm(episode: Episode) {
  const draft = useDraft(`draft:episode:${episode.id}`, valuesOf(episode), episode.version);
  const save = useSaveEpisode(episode, draft);
  const conflict = draft.dirty && episode.version > draft.version;
  const { number, items } = draft.values;
  const savable =
    draft.dirty && !conflict && number !== null && items.length <= MAX_TRACKS && !save.isPending;
  const change = (next: Partial<EpisodeValues>): void => {
    draft.change((values) => ({ ...values, ...next }));
  };
  return { draft, save, conflict, savable, change };
}

function Loaded({
  episode,
  renderProgrammeLink,
  onUnsaved,
}: EpisodeEditorProps & { readonly episode: Episode }): ReactNode {
  const { draft, save, conflict, savable, change } = useEpisodeForm(episode);
  const usage = useQuery(episodeQueries.usage(useEpisodeRepository(), episode.id));
  const [pane, setPane] = useState<Pane>('tracklist');
  const [announcement, setAnnouncement] = useState('');
  const submit = (): void => {
    if (savable) {
      save.mutate(draft.values);
    }
  };
  useSaveKey(submit);
  useReportUnsaved(draft.dirty, draft.discard, onUnsaved);
  const problem = problemOf(draft.values, episode.slotMs);
  const tracksChanged = keysOf(draft.values).join() !== keysOf(draft.base).join();
  const discard = (): void => {
    save.reset();
    draft.discard();
  };
  return (
    <Page
      title={titleOf(episode)}
      flush
      oneLine
      actions={
        <>
          <span className={styles.programme} title={episode.programmeTitle}>
            {renderProgrammeLink({ id: episode.programmeId, title: episode.programmeTitle })}
          </span>
          <EpisodeStatusBadge status={episode.status} />
          <SaveActions
            dirty={draft.dirty}
            saving={save.isPending}
            disabled={!savable}
            onSave={submit}
            onDiscard={discard}
          />
        </>
      }
    >
      <div className={styles.switch}>
        <SegmentedControl label="Show" options={PANES} value={pane} onValueChange={setPane} />
      </div>
      <div className={styles.split} data-pane={pane}>
        <section className={styles.catalogue} aria-label="Catalogue">
          <TrackPicker
            added={new Set(keysOf(draft.values))}
            onAdd={(tracks) => {
              draft.change((values) => ({ ...values, items: appendTracks(values.items, tracks) }));
              setAnnouncement(
                tracks.length === 1
                  ? `${tracks[0]?.title ?? 'Track'} added`
                  : `${String(tracks.length)} tracks added`,
              );
            }}
          />
          <VisuallyHidden>
            <span aria-live="polite">{announcement}</span>
          </VisuallyHidden>
        </section>
        <section className={styles.tracklist} aria-label="Episode">
          <EpisodeNotices
            conflict={conflict}
            restored={draft.restored}
            error={draft.dirty ? save.error : null}
            demotion={
              draft.base.status === 'ready' && tracksChanged && problem !== null ? problem : null
            }
            onReload={discard}
            onKeep={() => {
              save.reset();
              draft.moveTo(valuesOf(episode), episode.version);
            }}
          />
          <TracklistPane
            values={draft.values}
            slotMs={episode.slotMs}
            usage={usage.data}
            onChange={change}
          />
        </section>
      </div>
    </Page>
  );
}

/** Editor of an episode: the catalogue beside the tracklist, saved on request. */
export function EpisodeEditor(props: EpisodeEditorProps): ReactNode {
  const episode = useQuery(episodeQueries.detail(useEpisodeRepository(), props.episodeId));
  if (episode.data !== undefined) {
    return <Loaded key={episode.data.id} {...props} episode={episode.data} />;
  }
  return (
    <Page title="Episode">
      {episode.isError ? (
        <ErrorState
          title="Could not load the episode"
          message={getErrorMessage(episode.error)}
          onRetry={() => {
            void episode.refetch();
          }}
        />
      ) : (
        <Spinner label="Loading the episode" />
      )}
    </Page>
  );
}
