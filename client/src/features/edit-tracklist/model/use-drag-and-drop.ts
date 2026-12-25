import { combine } from '@atlaskit/pragmatic-drag-and-drop/combine';
import {
  draggable,
  dropTargetForElements,
  monitorForElements,
} from '@atlaskit/pragmatic-drag-and-drop/element/adapter';
import { autoScrollForElements } from '@atlaskit/pragmatic-drag-and-drop-auto-scroll/element';
import {
  attachClosestEdge,
  extractClosestEdge,
} from '@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge';
import { useEffect, useEffectEvent, useState } from 'react';
import type { RefObject } from 'react';

type Edge = 'top' | 'bottom';

const scrollParent = (element: Element): Element | null => {
  let parent = element.parentElement;
  while (parent !== null && !/auto|scroll/.test(getComputedStyle(parent).overflowY)) {
    parent = parent.parentElement;
  }
  return parent;
};

/** Where an item lands when dropped on an edge of another. */
export function dropPosition(from: number, over: number, edge: Edge): number {
  const insert = edge === 'top' ? over : over + 1;
  return from < insert ? insert - 1 : insert;
}

/** Reports drops within one list and scrolls it while something is dragged near its end. */
export function useDropMonitor(
  list: RefObject<HTMLElement | null>,
  listId: string,
  onMove: (from: number, to: number) => void,
): void {
  const move = useEffectEvent(onMove);
  useEffect(() => {
    const element = list.current;
    if (element === null) {
      return undefined;
    }
    const scrolled = scrollParent(element);
    return combine(
      ...(scrolled === null ? [] : [autoScrollForElements({ element: scrolled })]),
      monitorForElements({
        canMonitor: ({ source }) => source.data['listId'] === listId,
        onDrop: ({ source, location }) => {
          const target = location.current.dropTargets[0]?.data;
          const edge = target === undefined ? null : extractClosestEdge(target);
          if (edge === 'top' || edge === 'bottom') {
            const from = source.data['index'] as number;
            move(from, dropPosition(from, target?.['index'] as number, edge));
          }
        },
      }),
    );
  }, [list, listId]);
}

/** Makes a row draggable by its handle and tells which edge something is about to land on. */
export function useDraggableRow(
  row: RefObject<HTMLElement | null>,
  handle: RefObject<HTMLElement | null>,
  listId: string,
  index: number,
) {
  const [edge, setEdge] = useState<Edge | null>(null);
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    const element = row.current;
    const dragHandle = handle.current;
    if (element === null || dragHandle === null) {
      return undefined;
    }
    const data = { listId, index };
    const show = (self: { data: Record<string | symbol, unknown> }) => {
      setEdge(extractClosestEdge(self.data) as Edge | null);
    };
    return combine(
      draggable({
        element,
        dragHandle,
        getInitialData: () => data,
        onDragStart: () => {
          setDragging(true);
        },
        onDrop: () => {
          setDragging(false);
        },
      }),
      dropTargetForElements({
        element,
        canDrop: ({ source }) => source.data['listId'] === listId && source.element !== element,
        getData: ({ input }) =>
          attachClosestEdge(data, { element, input, allowedEdges: ['top', 'bottom'] }),
        onDrag: ({ self }) => {
          show(self);
        },
        onDragLeave: () => {
          setEdge(null);
        },
        onDrop: () => {
          setEdge(null);
        },
      }),
    );
  }, [row, handle, listId, index]);
  return { edge, dragging };
}
