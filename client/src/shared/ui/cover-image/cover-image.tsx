import { useState } from 'react';
import type { ReactNode } from 'react';

import styles from './cover-image.module.css';

export type CoverSize = 'sm' | 'md' | 'lg';

export interface CoverImageProps {
  /** Address of the picture; `null` shows the empty square. */
  readonly src: string | null;
  readonly size?: CoverSize | undefined;
}

/**
 * Square picture of a fixed size, decorative beside the name of its object. It loads lazily, sends
 * no referrer to other hosts, and falls back to an empty square.
 */
export function CoverImage({ src, size = 'sm' }: CoverImageProps): ReactNode {
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <span className={styles.frame} data-size={size}>
      {src !== null && src !== failed && (
        <img
          className={styles.image}
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => {
            setFailed(src);
          }}
        />
      )}
    </span>
  );
}
