import { useEffect, useEffectEvent } from 'react';

/** Hands the parent a way to drop the edits while there are unsaved ones, and `null` otherwise. */
export function useReportUnsaved(
  dirty: boolean,
  discard: () => void,
  report: (discard: (() => void) | null) => void,
): void {
  const tell = useEffectEvent((unsaved: boolean) => {
    report(unsaved ? discard : null);
  });
  useEffect(() => {
    tell(dirty);
    return () => {
      tell(false);
    };
  }, [dirty]);
}
