import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { matchSuggestions } from './suggestions';

type ListAutocompleteOptions = {
  /** The text in the box. */
  value: string;
  onChange: (value: string) => void;
  /** Values to offer; those containing the text so far are listed, in this order. */
  suggestions: readonly string[] | undefined;
  /** Called when one of the listed suggestions is chosen, after `onChange` with it. */
  onPick?: (value: string) => void;
  /**
   * What Escape does once the list is closed, e.g. clearing a search box. Without it, that
   * Escape is left alone (a dialog around the field can still use it).
   */
  onEscapeWhileClosed?: () => void;
};

/**
 * The WAI-ARIA combobox pattern with list autocomplete, for a text box with suggestions, shared by
 * `SearchField` and `TextField` so they behave the same: matches drop down under the box as the
 * visitor types, ↓ and ↑ highlight one (wrapping) while focus stays in the box, Enter or a click
 * picks it, Escape closes the list and Tab or leaving the box closes it too. Free text is always
 * allowed. With no `suggestions` the box is a plain text box and the hook does nothing.
 *
 * Spread `inputProps` on the `<input>` and render a {@link SuggestionList} with the rest.
 */
export function useListAutocomplete({
  value,
  onChange,
  suggestions,
  onPick,
  onEscapeWhileClosed,
}: ListAutocompleteOptions) {
  const listId = useId();
  const listRef = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(-1);
  const matches = useMemo(
    () => (suggestions ? matchSuggestions(suggestions, value) : []),
    [suggestions, value],
  );
  const listOpen = open && matches.length > 0;
  // The text can change from outside (a clear, a pick), leaving an old index past the end.
  const active = listOpen && highlighted < matches.length ? highlighted : -1;
  const optionId = (index: number) => `${listId}-${index}`;

  // Keep the highlighted option in view when the list scrolls.
  useEffect(() => {
    if (active < 0) return;
    // scrollIntoView is missing in jsdom.
    listRef.current?.children[active]?.scrollIntoView?.({ block: 'nearest' });
  }, [active]);

  function close() {
    setOpen(false);
    setHighlighted(-1);
  }

  function pick(suggestion: string) {
    onChange(suggestion);
    onPick?.(suggestion);
    close();
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (!suggestions) return;
    switch (event.key) {
      case 'ArrowDown':
        if (matches.length === 0) return;
        event.preventDefault();
        setOpen(true);
        setHighlighted(listOpen ? (active + 1) % matches.length : 0);
        return;
      case 'ArrowUp':
        if (!listOpen) return;
        event.preventDefault();
        setHighlighted(active <= 0 ? matches.length - 1 : active - 1);
        return;
      case 'Enter':
        // With nothing highlighted, Enter submits the form as usual.
        if (active < 0) return;
        event.preventDefault();
        pick(matches[active]!);
        return;
      case 'Escape':
        if (listOpen) {
          event.preventDefault();
          close();
        } else if (onEscapeWhileClosed) {
          event.preventDefault();
          onEscapeWhileClosed();
        }
        return;
      case 'Tab':
        close();
        return;
    }
  }

  const inputProps = suggestions
    ? {
        role: 'combobox' as const,
        'aria-autocomplete': 'list' as const,
        'aria-expanded': listOpen,
        'aria-controls': listId,
        'aria-activedescendant': active >= 0 ? optionId(active) : undefined,
        autoComplete: 'off',
        onKeyDown,
        onBlur: close,
        /** Call from the input's own change handler, after passing the text on. */
        onType: () => {
          setOpen(true);
          setHighlighted(-1);
        },
      }
    : null;

  return { inputProps, listRef, listId, listOpen, matches, active, optionId, pick, close };
}

export type ListAutocomplete = ReturnType<typeof useListAutocomplete>;
