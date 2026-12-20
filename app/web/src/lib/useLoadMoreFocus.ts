import { useEffect, useRef } from 'react';

/**
 * Keeps keyboard focus in a list that grows with "Load more". While a page loads, the button
 * keeps focus (Button stays focusable while `loading`). When the last page arrives, the button
 * goes away and the browser drops focus to `<body>`; this moves it to the first new item
 * instead, so a keyboard or screen-reader user carries on where the list grew.
 *
 * Call the returned function when Load more is pressed. `count` is how many items the list
 * shows, and `findItem` returns the element to focus for the item at an index (its link).
 * Focus moves only if it was lost, never away from something the user moved to meanwhile.
 */
export function useLoadMoreFocus(
  count: number,
  findItem: (index: number) => HTMLElement | null | undefined,
): () => void {
  /** The index of the first item the pending page adds; null when no page is pending. */
  const firstNew = useRef<number | null>(null);

  useEffect(() => {
    const index = firstNew.current;
    if (index === null || count <= index) return;
    firstNew.current = null;
    const active = document.activeElement;
    if (active === null || active === document.body) findItem(index)?.focus();
  }, [count, findItem]);

  return () => {
    firstNew.current = count;
  };
}
