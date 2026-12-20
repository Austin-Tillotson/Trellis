// Pure helpers for Combobox: which option a key highlights, and what the live region says.

/**
 * The option to highlight after Up or Down, wrapping around the ends. `current` is -1 when
 * nothing is highlighted: Down then starts at the first option and Up at the last. -1 when the
 * list is empty.
 */
export function nextHighlight(
  current: number,
  count: number,
  key: 'ArrowDown' | 'ArrowUp',
): number {
  if (count === 0) return -1;
  if (key === 'ArrowDown') return current < 0 || current >= count - 1 ? 0 : current + 1;
  return current <= 0 || current >= count ? count - 1 : current - 1;
}

/** What the polite live region says about the open list: "Loading…", "No results", "5 results". */
export function resultsMessage(count: number, loading: boolean): string {
  if (loading) return 'Loading…';
  if (count === 0) return 'No results';
  return count === 1 ? '1 result' : `${count} results`;
}

/** The clear button's name: "Clear manager" for a "Manager" box. */
export function clearLabel(label: string): string {
  return `Clear ${label.toLocaleLowerCase()}`;
}
