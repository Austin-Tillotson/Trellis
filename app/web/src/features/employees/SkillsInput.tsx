import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { Tag } from '../../components/ui/Tag';
import { addSkills, MAX_SKILLS } from './profileRules';
import styles from './SkillsInput.module.css';

type SkillsInputProps = {
  label: string;
  /** The chosen skills, in order. */
  value: readonly string[];
  onChange: (skills: string[]) => void;
  /** Skill names to suggest (e.g. everyone's skills), offered through a `<datalist>`. */
  suggestions?: readonly string[];
  /** A problem from outside, e.g. the API's. A problem with the typed text shows first. */
  error?: string;
  id?: string;
};

/**
 * A list of skills to edit: removable tags, then a text box. Enter or a comma adds what's typed
 * (and leaving the box adds it too, so nothing typed is lost on Save); Backspace in the empty box
 * removes the last skill. Duplicates (ignoring case) and more than {@link MAX_SKILLS} are refused
 * with a message under the box. Suggestions come from a native `<datalist>`.
 */
export function SkillsInput({
  label,
  value,
  onChange,
  suggestions = [],
  error,
  id: givenId,
}: SkillsInputProps) {
  const generatedId = useId();
  const id = givenId ?? generatedId;
  const listId = `${id}-suggestions`;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const counterId = `${id}-counter`;
  const inputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const shownError = problem ?? error;

  /** Adds `names`, then leaves `rest` (text after the last comma) in the box. */
  const commit = (names: readonly string[], rest = '') => {
    const result = addSkills(value, names, suggestions);
    if (result.skills.length !== value.length) onChange(result.skills);
    if (result.rejected) {
      setText([...result.rejected.remaining, rest].filter(Boolean).join(', '));
      setProblem(result.rejected.problem);
    } else {
      setText(rest);
      setProblem(null);
    }
  };

  const remove = (index: number) => {
    onChange(value.filter((_, i) => i !== index));
    setProblem(null);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault(); // Enter would submit the form; the comma isn't part of a name.
      commit([text]);
    } else if (event.key === 'Backspace' && text === '' && value.length > 0) {
      event.preventDefault();
      remove(value.length - 1);
    }
  };

  const chosen = new Set(value.map((skill) => skill.toLowerCase()));
  const offered = suggestions.filter((name) => !chosen.has(name.toLowerCase()));

  return (
    <div className={styles['skills-input']}>
      <label htmlFor={id} className={styles['skills-input__label']}>
        {label}
      </label>
      <div
        className={styles['skills-input__box']}
        data-invalid={shownError ? true : undefined}
        onClick={(event) => {
          if (event.target === event.currentTarget) inputRef.current?.focus();
        }}
      >
        {value.length > 0 && (
          <ul className={styles['skills-input__tags']} aria-label={`${label} added`}>
            {value.map((skill, index) => (
              <li key={skill}>
                <Tag
                  onRemove={() => {
                    remove(index);
                    inputRef.current?.focus();
                  }}
                >
                  {skill}
                </Tag>
              </li>
            ))}
          </ul>
        )}
        <input
          ref={inputRef}
          id={id}
          type="text"
          list={listId}
          value={text}
          autoComplete="off"
          className={styles['skills-input__control']}
          aria-invalid={shownError ? true : undefined}
          aria-describedby={[hintId, shownError && errorId, counterId].filter(Boolean).join(' ')}
          onChange={(event) => {
            // A comma that arrives as text (pasted, or from a phone keyboard) adds too.
            const parts = event.target.value.split(',');
            const rest = parts.pop() ?? '';
            if (parts.length > 0) {
              commit(parts, rest);
            } else {
              setText(rest);
              setProblem(null);
            }
          }}
          onKeyDown={onKeyDown}
          onBlur={() => commit([text])}
        />
        <datalist id={listId}>
          {offered.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
      </div>
      <div className={styles['skills-input__footer']}>
        <div>
          <p id={hintId} className={styles['skills-input__hint']}>
            Press Enter or comma to add a skill.
          </p>
          {shownError && (
            <p id={errorId} className={styles['skills-input__error']}>
              {shownError}
            </p>
          )}
        </div>
        <span id={counterId} className={styles['skills-input__counter']}>
          {value.length} / {MAX_SKILLS}
        </span>
      </div>
    </div>
  );
}
