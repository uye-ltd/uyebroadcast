import { useState } from 'react';

/** Values being edited, with the server version and values they started from. */
export interface Draft<T> {
  readonly values: T;
  readonly base: T;
  readonly version: number;
}

export interface DraftControl<T> {
  /** The edited values, or the server's while nothing is edited. */
  readonly values: T;
  /** Server values the edits started from. */
  readonly base: T;
  /** Server version the edits started from; a save sends it. */
  readonly version: number;
  readonly dirty: boolean;
  /** True when the edits were brought back from an earlier visit. */
  readonly restored: boolean;
  readonly change: (update: (values: T) => T) => void;
  /**
   * Moves to a newer server state. Edits are kept unless they are what was `sent` to the server;
   * without `sent` they are always kept, to be saved over the newer state.
   */
  readonly moveTo: (server: T, version: number, sent?: T) => void;
  readonly discard: () => void;
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

function read<T>(key: string): Draft<T> | null {
  const stored = sessionStorage.getItem(key);
  return stored === null ? null : (JSON.parse(stored) as Draft<T>);
}

function write<T>(key: string, draft: Draft<T> | null): void {
  try {
    if (draft === null) {
      sessionStorage.removeItem(key);
    } else {
      sessionStorage.setItem(key, JSON.stringify(draft));
    }
  } catch {
    // A full or blocked storage only loses the copy; the edits stay on the page.
  }
}

/**
 * Edits of a versioned server object. Unsaved edits are copied to `sessionStorage` under `key`, so
 * they survive a reload and the trip to the sign-in page.
 */
export function useDraft<T>(key: string, server: T, serverVersion: number): DraftControl<T> {
  const [state, setState] = useState(() => {
    const stored = read<T>(key);
    return { draft: stored, restored: stored !== null };
  });
  const { draft, restored } = state;

  const keep = (next: Draft<T> | null): Draft<T> | null => {
    const kept = next === null || same(next.values, next.base) ? null : next;
    write(key, kept);
    return kept;
  };

  return {
    values: draft?.values ?? server,
    base: draft?.base ?? server,
    version: draft?.version ?? serverVersion,
    dirty: draft !== null,
    restored: restored && draft !== null,
    change: (update) => {
      setState((current) => {
        const from = current.draft ?? { values: server, base: server, version: serverVersion };
        return { ...current, draft: keep({ ...from, values: update(from.values) }) };
      });
    },
    moveTo: (base, version, sent) => {
      setState(({ draft: current }) => {
        if (current === null || (sent !== undefined && same(current.values, sent))) {
          return { draft: keep(null), restored: false };
        }
        return { draft: keep({ values: current.values, base, version }), restored: false };
      });
    },
    discard: () => {
      setState({ draft: keep(null), restored: false });
    },
  };
}
