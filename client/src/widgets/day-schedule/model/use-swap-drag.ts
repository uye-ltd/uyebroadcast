import { combine } from '@atlaskit/pragmatic-drag-and-drop/combine';
import {
  draggable,
  dropTargetForElements,
} from '@atlaskit/pragmatic-drag-and-drop/element/adapter';
import { useEffect, useEffectEvent, useState } from 'react';
import type { RefObject } from 'react';

import { autoScrollAround } from '@/shared/lib/drag';

/** Scrolls the box while a block is dragged near its edge. */
export function useDragScroll(box: RefObject<HTMLElement | null>): void {
  useEffect(() => (box.current === null ? undefined : autoScrollAround(box.current)), [box]);
}

/** Lets a block be dropped on another one of the same `column` to change places with it. */
export function useSwapDrag(
  block: RefObject<HTMLElement | null>,
  {
    column,
    id,
    enabled,
  }: { readonly column: string; readonly id: string; readonly enabled: boolean },
  onSwap: (droppedId: string) => void,
): 'over' | 'source' | undefined {
  const [drag, setDrag] = useState<'over' | 'source'>();
  const drop = useEffectEvent(onSwap);
  useEffect(() => {
    const element = block.current;
    if (element === null || !enabled) {
      return undefined;
    }
    const clear = (): void => {
      setDrag(undefined);
    };
    return combine(
      draggable({
        element,
        getInitialData: () => ({ column, id }),
        onDragStart: () => {
          setDrag('source');
        },
        onDrop: clear,
      }),
      dropTargetForElements({
        element,
        canDrop: ({ source }) => source.data['column'] === column && source.element !== element,
        onDragEnter: () => {
          setDrag('over');
        },
        onDragLeave: clear,
        onDrop: ({ source }) => {
          clear();
          drop(source.data['id'] as string);
        },
      }),
      clear,
    );
  }, [block, column, id, enabled]);
  return drag;
}
