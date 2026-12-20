import { Search, X } from 'lucide-react';
import { useId, useImperativeHandle, useRef, type Ref } from 'react';
import { classNames } from '../../lib/classNames';
import { Icon } from './Icon';
import styles from './SearchField.module.css';
import { SuggestionList } from './SuggestionList';
import { useListAutocomplete } from './useListAutocomplete';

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
 * With `suggestions` it follows the WAI-ARIA combobox pattern with list autocomplete (see
 * {@link useListAutocomplete}, shared with `TextField`): Escape closes the list, and a second
 * Escape clears the box.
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
  const inputRef = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => inputRef.current as HTMLInputElement, []);
  const autocomplete = useListAutocomplete({
    value,
    onChange,
    suggestions,
    onPick,
    // A second Escape clears the box.
    onEscapeWhileClosed: () => {
      if (value) onChange('');
    },
  });
  const { onType, ...comboboxProps } = autocomplete.inputProps ?? {};

  function clear() {
    onChange('');
    autocomplete.close();
    // The clear button disappears, so keep focus somewhere useful.
    inputRef.current?.focus();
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
        {...comboboxProps}
        onChange={(event) => {
          onChange(event.target.value);
          onType?.();
        }}
      />
      <SuggestionList autocomplete={autocomplete} />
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
