/** Lower case with spaces trimmed and collapsed, for comparing text as typed. */
function normalise(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

/**
 * The suggestions that contain `text` anywhere, ignoring case and extra spaces, each once and in
 * their original order. Nothing for empty text.
 */
export function matchSuggestions(suggestions: readonly string[], text: string): string[] {
  const wanted = normalise(text);
  if (wanted === '') return [];
  return [...new Set(suggestions)].filter((suggestion) => normalise(suggestion).includes(wanted));
}
