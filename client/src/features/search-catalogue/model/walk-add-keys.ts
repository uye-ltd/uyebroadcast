import type { KeyboardEvent } from 'react';

/** Moves between the add keys of a list with the arrow keys. */
export function walkAddKeys(event: KeyboardEvent<HTMLElement>): void {
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (step === undefined) {
    return;
  }
  const keys = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-add]')];
  const at = keys.indexOf(document.activeElement as HTMLElement);
  if (at === -1) {
    return;
  }
  event.preventDefault();
  keys[at + step]?.focus();
}
