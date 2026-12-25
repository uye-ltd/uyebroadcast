import type { CSSProperties, ReactNode, Ref } from 'react';

import styles from './day-block.module.css';

/** Pixels of a line of text in a block. */
const LINE = 15;

/** Under 16px only the colour fits, under 40px one line (`docs/design-system.md`). */
function detailOf(height: number): 'bar' | 'line' | 'full' {
  if (height < 16) {
    return 'bar';
  }
  return height < 40 ? 'line' : 'full';
}

/** One line of a block under its time. */
export interface DayBlockLine {
  readonly key: string;
  readonly text: ReactNode;
  readonly strong?: boolean | undefined;
  /** Colour of the ground that the line speaks of, when there are several. */
  readonly swatch?: string | undefined;
}

export interface DayBlockProps {
  /** Everything the block says, for screen readers and as the tooltip. */
  readonly name: string;
  readonly time: string;
  /** Nailed to the clock: the time is printed on a plate. */
  readonly hard?: boolean | undefined;
  /** As many as fit are shown, the first ones first. */
  readonly lines: readonly DayBlockLine[];
  /** Icons and words at the end of the first line. */
  readonly marks?: ReactNode;
  /** Grounds side by side, each as wide as its weight. */
  readonly grounds: readonly {
    readonly key: string;
    readonly weight: number;
    readonly fill: string;
  }[];
  readonly stripe: string;
  /** Pixels of the block, which decide how much of it can be written. */
  readonly height: number;
  /** Over, playing, or too late to change. */
  readonly phase?: 'past' | 'live' | 'locked' | undefined;
  /** Something is carried over it, or it is being carried itself. */
  readonly drag?: 'over' | 'source' | undefined;
  readonly ref?: Ref<HTMLButtonElement> | undefined;
  readonly onOpen: () => void;
}

/** A part of a day that opens on a press; goes into a `DaySlot`. */
export function DayBlock({
  name,
  time,
  hard = false,
  lines,
  marks,
  grounds,
  stripe,
  height,
  phase,
  drag,
  ref,
  onOpen,
}: DayBlockProps): ReactNode {
  const detail = detailOf(height);
  const room = detail === 'full' ? Math.floor((height - LINE) / LINE) : 1;
  return (
    <button
      ref={ref}
      type="button"
      className={styles.block}
      data-detail={detail}
      data-phase={phase}
      data-drag={drag}
      aria-label={name}
      title={name}
      style={{ '--stripe': stripe } as CSSProperties}
      onClick={onOpen}
    >
      <span className={styles.grounds} aria-hidden="true">
        {grounds.map(({ key, weight, fill }) => (
          <span
            key={key}
            className={styles.ground}
            style={{ '--weight': weight, '--fill': fill } as CSSProperties}
          />
        ))}
      </span>
      <span className={styles.text} aria-hidden="true">
        <span className={styles.head}>
          <span className={styles.time} data-hard={hard || undefined}>
            {time}
          </span>
          {marks !== undefined && <span className={styles.marks}>{marks}</span>}
        </span>
        {lines.slice(0, room).map(({ key, text, strong = false, swatch }) => (
          <span key={key} className={styles.line} data-strong={strong || undefined}>
            {swatch !== undefined && (
              <span className={styles.swatch} style={{ '--swatch': swatch } as CSSProperties} />
            )}
            {text}
          </span>
        ))}
      </span>
    </button>
  );
}
