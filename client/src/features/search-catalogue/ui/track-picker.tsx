import { useState } from 'react';
import type { ReactNode } from 'react';

import type { Track } from '@/entities/track';
import { useDebouncedValue } from '@/shared/lib/react';
import { Button, Icon, Tabs, TextField } from '@/shared/ui';

import {
  NO_FILTERS,
  releaseFilterCount,
  releaseQueryOf,
  trackFilterCount,
  trackQueryOf,
} from '../model/filters';
import type { Filters } from '../model/filters';

import { ReleaseFilters, TrackFilters } from './filter-panel';
import { ReleaseSearch } from './release-search';
import { TrackSearch } from './track-search';

import styles from './track-picker.module.css';

export interface TrackPickerProps {
  /** Keys that the target already holds; they are marked and can be added again. */
  readonly added: ReadonlySet<string>;
  readonly onAdd: (tracks: readonly Track[]) => void;
}

function FilterToggle({
  count,
  children,
}: {
  readonly count: number;
  readonly children: ReactNode;
}): ReactNode {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        size="sm"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
        }}
      >
        Filters{count > 0 ? ` (${String(count)})` : ''}
        <Icon name="chevron-down" />
      </Button>
      {open && children}
    </>
  );
}

/** Search of the catalogue for tracks and releases to add. */
export function TrackPicker({ added, onAdd }: TrackPickerProps): ReactNode {
  const [filters, setFilters] = useState(NO_FILTERS);
  const settled = useDebouncedValue(filters, 250);
  const change = (next: Partial<Filters>): void => {
    setFilters((current) => ({ ...current, ...next }));
  };
  const adding = { added, onAdd };
  return (
    <div className={styles.picker} data-picker>
      <TextField
        label="Search the catalogue"
        type="search"
        placeholder="Title, artist, release"
        value={filters.q}
        maxLength={200}
        onValueChange={(q) => {
          change({ q });
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            event.currentTarget
              .closest('[data-picker]')
              ?.querySelector<HTMLElement>('[data-add]')
              ?.focus();
          }
        }}
      />
      <Tabs
        label="Search for"
        items={[
          {
            value: 'tracks',
            label: 'Tracks',
            content: (
              <div className={styles.panel}>
                <FilterToggle count={trackFilterCount(filters)}>
                  <TrackFilters filters={filters} onChange={change} />
                </FilterToggle>
                <TrackSearch query={trackQueryOf(settled)} {...adding} />
              </div>
            ),
          },
          {
            value: 'releases',
            label: 'Releases',
            content: (
              <div className={styles.panel}>
                <FilterToggle count={releaseFilterCount(filters)}>
                  <ReleaseFilters filters={filters} onChange={change} />
                </FilterToggle>
                <ReleaseSearch query={releaseQueryOf(settled)} {...adding} />
              </div>
            ),
          },
        ]}
      />
    </div>
  );
}
