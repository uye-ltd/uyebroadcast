import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useDraft } from '@/shared/lib/draft';

beforeEach(() => {
  sessionStorage.clear();
});

describe('useDraft', () => {
  it('keeps edits across a remount and drops them when they match the server again', () => {
    const view = renderHook(() => useDraft('key', 'a', 1));
    act(() => {
      view.result.current.change(() => 'b');
    });
    view.unmount();
    const { result } = renderHook(() => useDraft('key', 'a', 1));

    expect(result.current).toMatchObject({ values: 'b', dirty: true, restored: true });
    act(() => {
      result.current.change(() => 'a');
    });
    expect(result.current).toMatchObject({ dirty: false, restored: false });
    expect(sessionStorage).toHaveLength(0);
  });

  it('keeps what was typed during a save and moves it to the new version', () => {
    const { result } = renderHook(() => useDraft('key', 'a', 1));
    act(() => {
      result.current.change(() => 'typed later');
    });
    act(() => {
      result.current.moveTo('sent', 2, 'sent');
    });

    expect(result.current).toMatchObject({ values: 'typed later', base: 'sent', version: 2 });
    act(() => {
      result.current.moveTo('server', 3, 'typed later');
    });
    expect(result.current.dirty).toBe(false);
  });

  it('keeps the edits on the page when the storage refuses them', () => {
    // A replaced global is restored reliably; a spy on the storage of the test DOM is not.
    vi.stubGlobal('sessionStorage', {
      getItem: () => null,
      removeItem: () => undefined,
      setItem: () => {
        throw new Error('full');
      },
    });
    const { result } = renderHook(() => useDraft('key', 'a', 1));
    act(() => {
      result.current.change(() => 'b');
    });

    expect(result.current.values).toBe('b');
  });
});
