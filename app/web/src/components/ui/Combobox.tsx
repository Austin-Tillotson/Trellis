import { X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { classNames } from '../../lib/classNames';
import { clearLabel, nextHighlight, resultsMessage } from './comboboxHelpers';
import styles from './Combobox.module.css';
import { IconButton } from './IconButton';

type ComboboxProps<T> = {
  /** The visible label, tied to the input with `<label for>`. */
  label: string;
  /** The chosen option, or null. */
  value: T | null;
  /** Called with the picked option, or null from the clear button. Nothing else changes it. */
  onChange: (value: T | null) => void;
  /**
   * Called with the text to search for whenever it changes: what's typed, or `''` when the
   * text goes back to the chosen option's label (or is cleared), so the list shows its first page.
   */
  onInputChange?: (text: string) => void;
  /** The options to list for the current text, already filtered (by the caller or the API). */
  options: readonly T[];
  getOptionKey: (option: T) => string;
  /** The text for an option: what the input shows once it's chosen. */
  getOptionLabel: (option: T) => string;
  /** How an option looks in the list. Defaults to its label. */
  renderOption?: (option: T) => ReactNode;
  /** The options are loading: the list says "Loading…" until some arrive. */
  loading?: boolean;
  /** A problem with the value, e.g. "Choose a manager". Shown under the field. */
  error?: string;
  /** The options couldn't be loaded. Shown in the list, in the options' place. */
  listError?: string;
  /** Help shown under the field. */
  hint?: ReactNode;
  /** What the list says when nothing matches. */
  emptyText?: string;
  disabled?: boolean;
  placeholder?: string;
  /** The input's ID, e.g. so a form can focus it when it has a problem. */
  id?: string;
  className?: string;
};

/**
 * A single choice from a list you can search: a text input with a list that drops down under it,
 * following the ARIA 1.2 combobox pattern (focus stays in the input; the highlighted option is
 * its `aria-activedescendant`).
 *
 * - The list opens on typing, ↓ or Alt+↓, or a click on the input; not on focus alone.
 * - ↓ and ↑ move through it, wrapping; Enter picks the highlighted option, and otherwise does
 *   nothing, so it never submits the form. Home and End move the caret, as in any input.
 * - The first Escape closes the list; a second drops the typed text, putting the chosen option's
 *   label back (or nothing). Tab closes the list and moves on.
 * - Only picking an option or the clear button changes the value: typing just searches, and
 *   leaving the input puts back the chosen option's label (or empties it, with none chosen).
 * - A polite live region says how many options are listed, while the list is open.
 */
export function Combobox<T>({
  label,
  value,
  onChange,
  onInputChange,
  options,
  getOptionKey,
  getOptionLabel,
  renderOption = getOptionLabel,
  loading = false,
  error,
  listError,
  hint,
  emptyText = 'No results',
  disabled = false,
  placeholder,
  id: givenId,
  className,
}: ComboboxProps<T>) {
  const generatedId = useId();
  const id = givenId ?? generatedId;
  const listId = `${id}-list`;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const optionId = (index: number) => `${id}-option-${index}`;
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  // What's typed, or null while the input shows the chosen option's label (or nothing).
  const [typed, setTyped] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(-1);
  const text = typed ?? (value === null ? '' : getOptionLabel(value));
  // The options can change under the highlight (a new search), leaving it past the end.
  const active = open && !listError && highlighted < options.length ? highlighted : -1;

  // Keep the highlighted option in view as it moves through a scrolling list.
  useEffect(() => {
    if (active < 0) return;
    // scrollIntoView is missing in jsdom.
    listRef.current?.children[active]?.scrollIntoView?.({ block: 'nearest' });
  }, [active]);

  /** Sets what's typed, telling the caller when the search text changes. */
  function setSearch(next: string | null) {
    if ((next ?? '') !== (typed ?? '')) onInputChange?.(next ?? '');
    setTyped(next);
  }

  function close() {
    setOpen(false);
    setHighlighted(-1);
  }

  function pick(option: T) {
    onChange(option);
    setSearch(null);
    close();
  }

  function clear() {
    onChange(null);
    setSearch(null);
    close();
    // The clear button goes away with the value, so focus goes back to the input.
    inputRef.current?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        if (!open) {
          setOpen(true);
          // Alt+↓ only opens the list; ↓ also highlights its first option.
          setHighlighted(event.altKey ? -1 : 0);
        } else {
          setHighlighted(nextHighlight(active, options.length, 'ArrowDown'));
        }
        return;
      case 'ArrowUp':
        if (!open) return;
        event.preventDefault();
        setHighlighted(nextHighlight(active, options.length, 'ArrowUp'));
        return;
      case 'Enter':
        // Never submits the form: Enter here is for picking.
        event.preventDefault();
        if (active >= 0) pick(options[active]!);
        return;
      case 'Escape':
        // Inside a dialog, Escape here is the combobox's, not the dialog's.
        if (open || typed !== null) event.preventDefault();
        if (open) close();
        // Drops what's typed: the input shows the chosen label again (or nothing), and the
        // search goes back to the first page.
        else if (typed !== null) setSearch(null);
        return;
      case 'Tab':
        // Never picks; leaving the input (onBlur) puts the label back.
        close();
        return;
    }
  }

  const status = listError
    ? listError
    : options.length === 0
      ? loading
        ? 'Loading…'
        : emptyText
      : null;
  const describedBy = [hint && hintId, error && errorId].filter(Boolean).join(' ') || undefined;
  const clearable = value !== null && !disabled;

  return (
    <div className={classNames(styles['combobox'], className)}>
      <label htmlFor={id} className={styles['combobox__label']}>
        {label}
      </label>
      <div className={styles['combobox__box']}>
        <input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={active >= 0 ? optionId(active) : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          autoComplete="off"
          className={classNames(
            styles['combobox__input'],
            clearable && styles['combobox__input--clearable'],
          )}
          value={text}
          placeholder={placeholder}
          disabled={disabled}
          onChange={(event) => {
            setSearch(event.target.value);
            setOpen(true);
            setHighlighted(-1);
          }}
          onClick={() => setOpen(true)}
          onKeyDown={onKeyDown}
          onBlur={() => {
            close();
            setSearch(null);
          }}
        />
        {clearable && (
          <IconButton
            icon={X}
            label={clearLabel(label)}
            size="sm"
            variant="ghost"
            className={styles['combobox__clear']}
            onClick={clear}
          />
        )}
        {open && (
          <div className={styles['combobox__popup']}>
            {status && <p className={styles['combobox__status']}>{status}</p>}
            <ul
              ref={listRef}
              id={listId}
              role="listbox"
              aria-label={label}
              className={styles['combobox__list']}
            >
              {!listError &&
                options.map((option, index) => (
                  <li
                    key={getOptionKey(option)}
                    id={optionId(index)}
                    role="option"
                    aria-selected={index === active}
                    className={classNames(
                      styles['combobox__option'],
                      index === active && styles['combobox__option--active'],
                      value !== null &&
                        getOptionKey(option) === getOptionKey(value) &&
                        styles['combobox__option--chosen'],
                    )}
                    // Keep focus in the input, so it doesn't blur (and close the list) first.
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => pick(option)}
                  >
                    {renderOption(option)}
                  </li>
                ))}
            </ul>
          </div>
        )}
      </div>
      {hint && (
        <p id={hintId} className={styles['combobox__hint']}>
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className={styles['combobox__error']}>
          {error}
        </p>
      )}
      <p role="status" className="visually-hidden">
        {open ? (listError ?? resultsMessage(options.length, loading && options.length === 0)) : ''}
      </p>
    </div>
  );
}
