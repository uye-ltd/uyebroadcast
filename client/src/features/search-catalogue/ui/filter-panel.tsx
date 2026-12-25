import type { ReactNode } from 'react';

import { Button, Checkbox, NumberField, TextField } from '@/shared/ui';

import { NO_FILTERS } from '../model/filters';
import type { Filters } from '../model/filters';

import { FacetFilter } from './facet-filter';

import styles from './track-picker.module.css';

interface PanelProps {
  readonly filters: Filters;
  readonly onChange: (change: Partial<Filters>) => void;
}

/** Filters of the track search. */
export function TrackFilters({ filters, onChange }: PanelProps): ReactNode {
  return (
    <div className={styles.filters}>
      <FacetFilter
        kind="tag"
        label="Tag"
        chosen={filters.tags}
        onChange={(tags) => {
          onChange({ tags });
        }}
      />
      <FacetFilter
        kind="label"
        label="Label"
        chosen={filters.labels}
        onChange={(labels) => {
          onChange({ labels });
        }}
      />
      <NumberField
        label="Year from"
        min={0}
        max={9999}
        value={filters.yearFrom}
        onValueChange={(yearFrom) => {
          onChange({ yearFrom });
        }}
      />
      <NumberField
        label="Year to"
        min={0}
        max={9999}
        value={filters.yearTo}
        onValueChange={(yearTo) => {
          onChange({ yearTo });
        }}
      />
      <NumberField
        label="Longer than"
        unit="min"
        min={0}
        value={filters.minutesFrom}
        onValueChange={(minutesFrom) => {
          onChange({ minutesFrom });
        }}
      />
      <NumberField
        label="Shorter than"
        unit="min"
        min={0}
        value={filters.minutesTo}
        onValueChange={(minutesTo) => {
          onChange({ minutesTo });
        }}
      />
      <Button
        size="sm"
        variant="quiet"
        onClick={() => {
          onChange({ ...NO_FILTERS, q: filters.q });
        }}
      >
        Clear filters
      </Button>
    </div>
  );
}

/** Filters of the release search. */
export function ReleaseFilters({ filters, onChange }: PanelProps): ReactNode {
  return (
    <div className={styles.filters}>
      <NumberField
        label="Year"
        min={0}
        max={9999}
        value={filters.releaseYear}
        onValueChange={(releaseYear) => {
          onChange({ releaseYear });
        }}
      />
      <TextField
        label="Label name"
        value={filters.releaseLabel}
        onValueChange={(releaseLabel) => {
          onChange({ releaseLabel });
        }}
        maxLength={200}
      />
      <Checkbox
        label="Show all editions"
        checked={filters.allEditions}
        onCheckedChange={(allEditions) => {
          onChange({ allEditions });
        }}
      />
    </div>
  );
}
