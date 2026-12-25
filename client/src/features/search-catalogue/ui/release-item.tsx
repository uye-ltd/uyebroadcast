import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { ReactNode } from 'react';

import { catalogueQueries, useCatalogueRepository } from '@/entities/catalogue';
import type { Release } from '@/entities/catalogue';
import { artistLine } from '@/entities/track';
import type { Track } from '@/entities/track';
import { getErrorMessage } from '@/shared/api';
import { Button, CoverImage, Icon, Notice, Spinner } from '@/shared/ui';

import { TrackResults } from './track-results';

import styles from './track-picker.module.css';

interface Adding {
  readonly added: ReadonlySet<string>;
  readonly onAdd: (tracks: readonly Track[]) => void;
}

function ReleaseTracks({
  release,
  added,
  onAdd,
}: Adding & { readonly release: Release }): ReactNode {
  const detail = useQuery(
    catalogueQueries.release(useCatalogueRepository(), release.source, release.releaseKey),
  );
  if (detail.isError) {
    return <Notice tone="danger">{getErrorMessage(detail.error)}</Notice>;
  }
  if (detail.data === undefined) {
    return <Spinner label="Loading tracks" />;
  }
  const { tracks, incomplete, trackCount, totalTracks } = detail.data;
  return (
    <div className={styles.releaseTracks}>
      {incomplete && (
        <Notice tone="warning">
          The catalogue has only {trackCount} of {totalTracks} tracks of this release.
        </Notice>
      )}
      <Button
        size="sm"
        data-add
        disabled={tracks.length === 0}
        onClick={() => {
          onAdd(tracks);
        }}
      >
        Add all {tracks.length} tracks
      </Button>
      <TrackResults
        label={`Tracks of ${release.title}`}
        tracks={tracks}
        added={added}
        onAdd={onAdd}
      />
    </div>
  );
}

/** A release that opens to its tracks. */
export function ReleaseItem({
  release,
  added,
  onAdd,
}: Adding & { readonly release: Release }): ReactNode {
  const [open, setOpen] = useState(false);
  const facts = [artistLine(release.artists), release.label, release.year].filter(Boolean);
  return (
    <li className={styles.release}>
      <button
        type="button"
        className={styles.releaseKey}
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
        }}
      >
        <CoverImage src={release.coverUrl} size="md" />
        <span className={styles.releaseText}>
          <span className={styles.releaseTitle}>{release.title}</span>
          <span className={styles.added}>{facts.join(' · ')}</span>
          <span className={styles.added}>
            {release.trackCount} tracks{release.incomplete ? ', incomplete' : ''}
          </span>
        </span>
        <Icon name={open ? 'chevron-down' : 'chevron-right'} />
      </button>
      {open && <ReleaseTracks release={release} added={added} onAdd={onAdd} />}
    </li>
  );
}
