import type { CSSProperties, ReactNode } from 'react';

import { COLOR_PALETTE, colorTone } from '@/shared/lib/color';
import { formatDuration } from '@/shared/lib/time';
import {
  Badge,
  DataTable,
  DurationMeter,
  EmptyState,
  ErrorState,
  IconButton,
  Skeleton,
  Spinner,
} from '@/shared/ui';
import type { DataTableColumn } from '@/shared/ui';

import { KitSection } from './kit-section';

import styles from './kit-page.module.css';

const MINUTE = 60_000;

interface Track {
  readonly key: string;
  readonly title: string;
  readonly artist: string;
  readonly ms: number;
}

const TRACKS: readonly Track[] = [
  { key: '1', title: 'Great Escape', artist: 'DJ Healer', ms: 401_000 },
  { key: '2', title: 'Судно (Борис Рыжий)', artist: 'Молчат Дома', ms: 141_000 },
  { key: '3', title: '2 The Sky', artist: 'Prime Minister of Doom', ms: 498_000 },
];

const COLUMNS: readonly DataTableColumn<Track>[] = [
  { id: 'title', header: 'Title', cell: (track) => track.title },
  { id: 'artist', header: 'Artist', cell: (track) => track.artist },
  {
    id: 'ms',
    header: 'Length',
    align: 'end',
    fit: true,
    cell: (track) => formatDuration(track.ms),
  },
  {
    id: 'actions',
    header: 'Actions',
    fit: true,
    cell: (track) => (
      <IconButton icon="close" label={`Remove ${track.title}`} size="sm" variant="quiet" />
    ),
  },
];

const meter = (label: string, minutes: number): ReactNode => (
  <DurationMeter
    label={label}
    totalMs={minutes * MINUTE}
    slotMs={60 * MINUTE}
    toleranceMs={5 * MINUTE}
  />
);

/** Lists, states, meters, and block colors. */
export function DataSamples(): ReactNode {
  return (
    <>
      <KitSection title="Tracks against the slot">
        <div className={styles.stack}>
          {meter('Too short', 48.5)}
          {meter('Fits with noise', 57.2)}
          {meter('Full', 61)}
          {meter('Over', 71.4)}
        </div>
      </KitSection>
      <KitSection title="List">
        <div className={styles.stack}>
          <DataTable label="Tracks" columns={COLUMNS} rows={TRACKS} rowKey={(track) => track.key} />
          <Skeleton label="Loading tracks" rows={3} />
        </div>
      </KitSection>
      <KitSection title="States">
        <Badge>Draft</Badge>
        <Badge tone="ok">Ready</Badge>
        <Badge tone="warning">Episode changed</Badge>
        <Badge tone="danger">1 gap</Badge>
        <Badge tone="info">Edited by hand</Badge>
        <Badge tone="live">On air</Badge>
        <Spinner />
        <ErrorState
          title="Could not load the day"
          message="The server did not answer."
          onRetry={() => undefined}
        />
        <EmptyState title="No episodes yet">
          Add the first one to put this programme on air.
        </EmptyState>
      </KitSection>
      <KitSection title="Block colours, coming and past">
        <div className={styles.tones}>
          {[
            ...COLOR_PALETTE,
            { value: '#ffff00', label: 'Yellow' },
            { value: '#000033', label: 'Navy' },
          ].flatMap(({ value, label }) => {
            const tone = colorTone(value);
            const colors = {
              '--tone-fill': tone.fill,
              '--tone-past': tone.past,
              '--tone-stripe': tone.stripe,
            } as CSSProperties;
            return [
              <div key={value} className={styles.tone} style={colors}>
                {label}
              </div>,
              <div key={`${value}-past`} className={styles.tone} style={colors} data-past>
                {label}
              </div>,
            ];
          })}
        </div>
      </KitSection>
    </>
  );
}
