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
  className,
}: RadioCardsProps<V>) {
  const name = useId();
  const errorId = `${name}-error`;
  return (
    <fieldset
      className={classNames(styles['radio-cards'], className)}
      aria-describedby={error ? errorId : undefined}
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
      {error && (
        <p id={errorId} className={styles['radio-cards__error']}>
          {error}
        </p>
      )}
    </fieldset>
  );
}
