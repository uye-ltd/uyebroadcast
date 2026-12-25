import { useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';

import { programmeQueries, useProgrammeRepository } from '@/entities/programme';
import type { Programme } from '@/entities/programme';
import { getErrorMessage } from '@/shared/api';
import { useDebouncedValue } from '@/shared/lib/react';
import {
  Badge,
  DataTable,
  EmptyState,
  ErrorState,
  LoadMore,
  SegmentedControl,
  Spinner,
  TextField,
} from '@/shared/ui';

import styles from './programme-list.module.css';

const SHOWN = [
  { value: 'active', label: 'Active' },
  { value: 'archived', label: 'Archived' },
  { value: 'all', label: 'All' },
] as const;

type Shown = (typeof SHOWN)[number]['value'];

const ARCHIVED: Record<Shown, boolean | null> = { active: false, archived: true, all: null };

interface LinkProps {
  /** Draws the link to the page of a programme. */
  readonly renderLink: (programme: Programme) => ReactNode;
}

function ProgrammeTable({
  programmes,
  renderLink,
}: LinkProps & { readonly programmes: readonly Programme[] }): ReactNode {
  return (
    <DataTable
      label="Programmes"
      rows={programmes}
      rowKey={(programme) => programme.id}
      columns={[
        {
          id: 'title',
          header: 'Title',
          cell: (programme) => (
            <span className={styles.title}>
              <span
                className={styles.swatch}
                style={{ '--swatch': programme.color } as CSSProperties}
                aria-hidden="true"
              />
              {renderLink(programme)}
              {programme.archived && <Badge>Archived</Badge>}
            </span>
          ),
        },
        {
          id: 'length',
          header: 'Length',
          align: 'end',
          fit: true,
          cell: (programme) => `${String(programme.durationMinutes)} min`,
        },
        {
          id: 'start',
          header: 'Start',
          fit: true,
          cell: (programme) => (programme.startMode === 'hard' ? 'Hard' : 'Soft'),
        },
      ]}
    />
  );
}

/** Programmes with search and the choice of archived ones. */
export function ProgrammeList({ renderLink }: LinkProps): ReactNode {
  const [text, setText] = useState('');
  const [shown, setShown] = useState<Shown>('active');
  const q = useDebouncedValue(text.trim(), 250);
  const list = useInfiniteQuery(
    programmeQueries.list(useProgrammeRepository(), { q, archived: ARCHIVED[shown] }),
  );
  const programmes = list.data?.pages.flatMap((page) => page.items) ?? [];
  const content = (): ReactNode => {
    if (list.isError) {
      return (
        <ErrorState
          title="Could not load the programmes"
          message={getErrorMessage(list.error)}
          onRetry={() => {
            void list.refetch();
          }}
        />
      );
    }
    if (list.isPending) {
      return <Spinner label="Loading programmes" />;
    }
    if (programmes.length === 0) {
      return (
        <EmptyState title="No programmes to show">
          {q === '' && shown === 'active'
            ? 'A programme has a fixed length, a colour, and episodes. Each episode is a tracklist that fills that length.'
            : 'Nothing matches. Change the search or the filter.'}
        </EmptyState>
      );
    }
    return <ProgrammeTable programmes={programmes} renderLink={renderLink} />;
  };
  return (
    <div className={styles.root}>
      <div className={styles.controls}>
        <div className={styles.search}>
          <TextField
            label="Search programmes"
            hideLabel
            type="search"
            placeholder="Search programmes"
            value={text}
            onValueChange={setText}
            maxLength={200}
          />
        </div>
        <SegmentedControl label="Show" options={SHOWN} value={shown} onValueChange={setShown} />
      </div>
      {content()}
      <LoadMore
        more={list.hasNextPage && !list.isError}
        loading={list.isFetchingNextPage}
        onMore={() => {
          void list.fetchNextPage();
        }}
      />
    </div>
  );
}
