import { useRef } from 'react';
import type { ReactNode } from 'react';

import { useCoverRepository } from '@/entities/cover';
import { getErrorMessage } from '@/shared/api';
import { Button, CoverImage, VisuallyHidden } from '@/shared/ui';

import { useUploadCover } from '../model/use-upload-cover';

import styles from './cover-field.module.css';

/** Cover of a programme or an episode: the picture, and keys to replace or remove it. */
export function CoverField({
  coverId,
  onChange,
}: {
  readonly coverId: string | null;
  readonly onChange: (coverId: string | null) => void;
}): ReactNode {
  const repository = useCoverRepository();
  const upload = useUploadCover(onChange);
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className={styles.root}>
      <CoverImage size="lg" src={coverId === null ? null : repository.thumbnailUrl(coverId)} />
      <div className={styles.keys}>
        <Button size="sm" disabled={upload.isPending} onClick={() => input.current?.click()}>
          {upload.isPending ? 'Uploading' : coverId === null ? 'Upload cover' : 'Replace cover'}
        </Button>
        {coverId !== null && (
          <Button
            size="sm"
            variant="quiet"
            onClick={() => {
              onChange(null);
            }}
          >
            Remove cover
          </Button>
        )}
      </div>
      <VisuallyHidden>
        <input
          ref={input}
          type="file"
          aria-label="Cover file"
          tabIndex={-1}
          accept="image/jpeg,image/png,image/webp"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file !== undefined) {
              upload.mutate(file);
            }
          }}
        />
      </VisuallyHidden>
      {upload.isError && (
        <p role="alert" className={styles.error}>
          {getErrorMessage(upload.error)}
        </p>
      )}
    </div>
  );
}
