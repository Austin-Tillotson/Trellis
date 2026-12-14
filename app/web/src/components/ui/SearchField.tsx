import { Search, X } from 'lucide-react';
import {
  useEffect,
  useId,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type Ref,
} from 'react';
import { classNames } from '../../lib/classNames';
import { Icon } from './Icon';
import styles from './SearchField.module.css';
import { matchSuggestions } from './suggestions';

type SearchFieldProps = {
  value: string;
  /** Called with the new text on every keystroke, and with `''` when cleared. */
  onChange: (value: string) => void;
  /** What the field searches, for screen readers ("Search employees"). Not shown. */
  label: string;
  placeholder?: string;
  className?: string;
  /** The input, e.g. to move focus back to it after the visitor clears the filters. */
  ref?: Ref<HTMLInputElement>;
  /**
   * Values to offer as the visitor types: those containing the text so far are listed under the
   * box, in this order. Turns the box into a combobox.
   */
  suggestions?: readonly string[];
  /**
   * Called when the visitor chooses one of the listed suggestions (Enter on the highlighted one,
   * or a click), after `onChange` with it. Typing a suggestion out in full isn't a pick.
   */
  onPick?: (value: string) => void;
};

/**
 * A search box with a search icon and, once there's text, a clear button. The label is visually
 * hidden (the placeholder and icon say what it is), but screen readers still read it.
 *
 * With `suggestions` it follows the WAI-ARIA combobox pattern with list autocomplete: matches
 * drop down under the box, ↓ and ↑ highlight one while focus stays in the box, Enter or a click
 * picks it, and Escape closes the list (a second Escape clears the box).
 */
export function SearchField({
  value,
  onChange,
  label,
  placeholder,
  className,
  ref,
  suggestions,
  onPick,
}: SearchFieldProps) {
  const id = useId();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  useImperativeHandle(ref, () => inputRef.current as HTMLInputElement, []);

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

  function clear() {
    onChange('');
    close();
    // The clear button disappears, so keep focus somewhere useful.
    inputRef.current?.focus();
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
        event.preventDefault();
        if (listOpen) close();
        else if (value) onChange('');
        return;
      case 'Tab':
        close();
        return;
    }
  }

  return (
    <div className={classNames(styles['search-field'], className)}>
      <label htmlFor={id} className="visually-hidden">
        {label}
      </label>
      <Icon icon={Search} className={styles['search-field__icon']} />
      <input
        ref={inputRef}
        id={id}
        type="search"
        className={styles['search-field__input']}
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        {...(suggestions && {
          role: 'combobox',
          'aria-autocomplete': 'list' as const,
          'aria-expanded': listOpen,
          'aria-controls': listId,
          'aria-activedescendant': active >= 0 ? optionId(active) : undefined,
        })}
        onChange={(event) => {
          onChange(event.target.value);
          setOpen(true);
          setHighlighted(-1);
        }}
        onKeyDown={onKeyDown}
        onBlur={close}
      />
      {listOpen && (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label="Suggestions"
          className={styles['search-field__suggestions']}
        >
          {matches.map((suggestion, index) => (
            <li
              key={suggestion}
              id={optionId(index)}
              role="option"
              aria-selected={index === active}
              className={classNames(
                styles['search-field__suggestion'],
                index === active && styles['search-field__suggestion--active'],
              )}
              // Keep focus in the box, so it doesn't blur (and close the list) before the click.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => pick(suggestion)}
            >
              {suggestion}
            </li>
          ))}
        </ul>
      )}
      {value && (
        <button
          type="button"
          className={styles['search-field__clear']}
          aria-label="Clear search"
          onClick={clear}
        >
          <Icon icon={X} size={14} />
        </button>
      )}
    </div>
  );
}
