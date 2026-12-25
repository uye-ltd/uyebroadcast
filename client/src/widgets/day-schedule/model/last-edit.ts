import type { DayRef } from '@/entities/day';
import type { Programme } from '@/entities/programme';
import { describeEdit, inverseOf } from '@/features/edit-day';
import type { DayEdit, EditDone } from '@/features/edit-day';

/** The last change made on this screen. */
export interface LastEdit extends DayRef {
  readonly text: string;
  /** The version it made. */
  readonly version: number;
  /** Whether the radio was given that version. */
  readonly sent: boolean;
  /** The request that takes it back; `null` if none restores the day. */
  readonly undo: DayEdit | null;
}

/** Notes a change, or that one was taken back. */
export function lastEditOf(
  { edit, before, after }: EditDone,
  programmes: readonly Programme[],
  undone: LastEdit | null = null,
): LastEdit {
  return {
    channelId: after.channelId,
    date: after.date,
    version: after.version,
    sent: after.sentVersion === after.version,
    text:
      undone === null
        ? describeEdit(edit, before, after)
        : `Undone: ${undone.text.charAt(0).toLowerCase()}${undone.text.slice(1)}`,
    undo: undone === null ? inverseOf(edit, before, after, programmes) : null,
  };
}
