import { useId, type ReactNode } from 'react';
import { classNames } from '../../lib/classNames';
import styles from './RadioCards.module.css';

export type RadioCardOption<V extends string> = {
  value: V;
  label: string;
  /** A second line under the label, e.g. "12.5 days left". */
  description?: ReactNode;
};

type RadioCardsProps<V extends string> = {
  /** Names the group (a `<legend>`). */
  legend: string;
  options: readonly RadioCardOption<V>[];
  /** The chosen option's value, or `null` for none yet. */
  value: V | null;
  onChange: (value: V) => void;
  /** A problem with the choice, shown under the cards. */
  error?: string;
  /** Help shown under the cards, e.g. why they're locked. */
  hint?: ReactNode;
  /** Locks the choice: the cards show it but can't change it. */
  disabled?: boolean;
  /**
   * An ID for the radio that takes focus first (the chosen one, else the first), so focus can be
   * moved to the group, e.g. to a problem with it.
   */
  id?: string;
  className?: string;
};

/**
 * A choice of one, drawn as a row of cards: a `<fieldset>` of real radio inputs, so arrow keys,
 * Tab and screen readers work as in any radio group. Each card is the radio's label; its
 * description is read after the name.
 */
export function RadioCards<V extends string>({
  legend,
  options,
  value,
  onChange,
  error,
  hint,
  disabled = false,
  id,
  className,
}: RadioCardsProps<V>) {
  const name = useId();
  const hintId = `${name}-hint`;
  const errorId = `${name}-error`;
  const describedBy = [hint && hintId, error && errorId].filter(Boolean).join(' ') || undefined;
  // The radio Tab reaches first: the chosen one, or the first when none is.
  const focusIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  return (
    <fieldset
      className={classNames(
        styles['radio-cards'],
        disabled && styles['radio-cards--disabled'],
        className,
      )}
      disabled={disabled}
      aria-describedby={describedBy}
    >
      <legend className={styles['radio-cards__legend']}>{legend}</legend>
      <div className={styles['radio-cards__options']}>
        {options.map((option, index) => {
          const checked = option.value === value;
          // From the position, not the value: a value may hold spaces or other characters IDs can't.
          const labelId = `${name}-${index}-label`;
          const descriptionId = `${name}-${index}-description`;
          return (
            <label
              key={option.value}
              className={classNames(
                styles['radio-cards__card'],
                checked && styles['radio-cards__card--checked'],
              )}
            >
              <input
                id={index === focusIndex ? id : undefined}
                type="radio"
                name={name}
                value={option.value}
                checked={checked}
                onChange={() => onChange(option.value)}
                aria-labelledby={labelId}
                aria-describedby={option.description ? descriptionId : undefined}
                className={classNames('visually-hidden', styles['radio-cards__input'])}
              />
              <span id={labelId} className={styles['radio-cards__label']}>
                {option.label}
              </span>
              {option.description && (
                <span id={descriptionId} className={styles['radio-cards__description']}>
                  {option.description}
                </span>
              )}
            </label>
          );
        })}
      </div>
      {hint && (
        <p id={hintId} className={styles['radio-cards__hint']}>
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className={styles['radio-cards__error']}>
          {error}
        </p>
      )}
    </fieldset>
  );
}
