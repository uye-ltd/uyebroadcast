import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { ReactNode } from 'react';

import { catalogueQueries, useCatalogueRepository } from '@/entities/catalogue';
import type { Facet, FacetKind } from '@/entities/catalogue';
import { useDebouncedValue } from '@/shared/lib/react';
import { Button, Combobox, Icon } from '@/shared/ui';

import styles from './track-picker.module.css';

/** Choice of several tags or labels, searched as typed; chosen ones are keys that remove them. */
export function FacetFilter({
  kind,
  label,
  chosen,
  onChange,
}: {
  readonly kind: FacetKind;
  readonly label: string;
  readonly chosen: readonly Facet[];
  readonly onChange: (chosen: readonly Facet[]) => void;
}): ReactNode {
  const [text, setText] = useState('');
  const q = useDebouncedValue(text, 250);
  const facets = useQuery(catalogueQueries.facets(useCatalogueRepository(), kind, q));
  const found = facets.data ?? [];
  return (
    <div className={styles.facet}>
      <Combobox
        label={label}
        value={null}
        suggestions={found.map((facet) => ({
          value: facet.key,
          label: facet.name,
          hint: String(facet.tracks),
        }))}
        onSearch={setText}
        loading={facets.isFetching}
        onValueChange={(suggestion) => {
          const facet = found.find((item) => item.key === suggestion?.value);
          if (facet !== undefined && !chosen.some((item) => item.key === facet.key)) {
            onChange([...chosen, facet]);
          }
        }}
      />
      {chosen.length > 0 && (
        <div className={styles.chips}>
          {chosen.map((facet) => (
            <Button
              key={facet.key}
              size="sm"
              aria-label={`Remove ${label.toLowerCase()} ${facet.name}`}
              onClick={() => {
                onChange(chosen.filter((item) => item.key !== facet.key));
              }}
            >
              {facet.name}
              <Icon name="close" />
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}
