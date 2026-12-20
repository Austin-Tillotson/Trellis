import { classNames } from '../../lib/classNames';
import styles from './SuggestionList.module.css';
import type { ListAutocomplete } from './useListAutocomplete';

/**
 * The list under a text box with suggestions ({@link useListAutocomplete}): as wide as the box,
 * over whatever follows. Its parent must be positioned (`position: relative`).
 */
export function SuggestionList({
  autocomplete,
}: {
  autocomplete: Pick<
    ListAutocomplete,
    'listOpen' | 'listRef' | 'listId' | 'matches' | 'active' | 'optionId' | 'pick'
  >;
}) {
  const { listOpen, listRef, listId, matches, active, optionId, pick } = autocomplete;
  if (!listOpen) return null;
  return (
    <ul
      ref={listRef}
      id={listId}
      role="listbox"
      aria-label="Suggestions"
      className={styles['suggestion-list']}
    >
      {matches.map((suggestion, index) => (
        <li
          key={suggestion}
          id={optionId(index)}
          role="option"
          aria-selected={index === active}
          className={classNames(
            styles['suggestion-list__option'],
            index === active && styles['suggestion-list__option--active'],
          )}
          // Keep focus in the box, so it doesn't blur (and close the list) before the click.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => pick(suggestion)}
        >
          {suggestion}
        </li>
      ))}
    </ul>
  );
}
