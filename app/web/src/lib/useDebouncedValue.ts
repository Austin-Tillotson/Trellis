import { useEffect, useState } from 'react';

type DebounceOptions<T> = {
  /**
   * Values to apply straight away instead of after the delay. For a search box: an emptied box
   * means no more typing to wait for, so the full list can come back at once.
   */
  immediate?: (value: T) => boolean;
};

/**
 * `value`, but only once it has stopped changing for `delayMs`. For search boxes: the field
 * updates on every keystroke, while the query waits until the visitor pauses typing.
 *
 * Starts with `value` itself, so a page opened with a search already in the URL doesn't wait.
 */
export function useDebouncedValue<T>(
  value: T,
  delayMs: number,
  { immediate }: DebounceOptions<T> = {},
): T {
  const [debounced, setDebounced] = useState(value);
  const passThrough = immediate?.(value) ?? false;

  // Taken on during this render (React's pattern for state that follows a prop), so no render
  // shows the old value, and typing that starts again afterwards debounces from this one.
  if (passThrough && !Object.is(debounced, value)) setDebounced(value);

  useEffect(() => {
    if (passThrough) return;
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs, passThrough]);

  return passThrough ? value : debounced;
}
