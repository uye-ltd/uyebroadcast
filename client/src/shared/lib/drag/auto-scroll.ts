import { autoScrollForElements } from '@atlaskit/pragmatic-drag-and-drop-auto-scroll/element';

/** Scrolls the closest box that can scroll while something is dragged near its edge. */
export function autoScrollAround(start: Element): () => void {
  let element: Element | null = start;
  while (element !== null && !/auto|scroll/.test(getComputedStyle(element).overflowY)) {
    element = element.parentElement;
  }
  return element === null ? () => undefined : autoScrollForElements({ element });
}
