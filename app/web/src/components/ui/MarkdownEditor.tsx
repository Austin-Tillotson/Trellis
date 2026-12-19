import { Bold, Heading2, Italic, Link, List, ListOrdered, type LucideIcon } from 'lucide-react';
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from 'react';
import { classNames } from '../../lib/classNames';
import { IconButton } from './IconButton';
import styles from './MarkdownEditor.module.css';
import {
  insertLink,
  PLACEHOLDER,
  toggleLinePrefix,
  wrapSelection,
  type EditState,
} from './markdownEditing';
import { MarkdownView } from './MarkdownView';
import { SegmentedControl } from './SegmentedControl';

type MarkdownEditorProps = {
  /** The visible label, tied to the textarea with `<label for>`. */
  label: string;
  value: string;
  onChange: (value: string) => void;
  /**
   * The most characters allowed, shown as a "1,204 / 10,000" counter. Counted as the API counts
   * them (a character, not a UTF-16 unit). Typing past it isn't blocked, so a long paste isn't
   * cut silently; the counter turns red and the form's check reports it.
   */
  maxLength?: number;
  /** A problem with the value, shown under the field, which is then marked invalid. */
  error?: string;
  /** Help shown under the field. */
  hint?: ReactNode;
  /** The textarea's `id`, e.g. so a form can focus the first field with a problem. */
  id?: string;
  /** The textarea, e.g. to focus it. */
  ref?: Ref<HTMLTextAreaElement>;
  /** Shown in the empty textarea. */
  placeholder?: string;
};

type Mode = 'write' | 'preview';

const MODES = [
  { value: 'write', label: 'Write' },
  { value: 'preview', label: 'Preview' },
] as const;

/** Whether shortcuts use ⌘ (Apple) or Ctrl, for the toolbar's labels. */
const isApple = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent);
const MOD = isApple ? '⌘' : 'Ctrl+';

type Action = {
  id: string;
  label: string;
  icon: LucideIcon;
  /** The letter for Ctrl/⌘ + letter, if it has a shortcut. */
  key?: string;
  apply: (state: EditState) => EditState;
};

const ACTIONS: readonly Action[] = [
  {
    id: 'bold',
    label: 'Bold',
    icon: Bold,
    key: 'b',
    apply: (s) => wrapSelection(s, '**', PLACEHOLDER.bold),
  },
  {
    id: 'italic',
    label: 'Italic',
    icon: Italic,
    key: 'i',
    apply: (s) => wrapSelection(s, '_', PLACEHOLDER.italic),
  },
  { id: 'heading', label: 'Heading', icon: Heading2, apply: (s) => toggleLinePrefix(s, 'heading') },
  { id: 'bullet', label: 'Bulleted list', icon: List, apply: (s) => toggleLinePrefix(s, 'bullet') },
  {
    id: 'number',
    label: 'Numbered list',
    icon: ListOrdered,
    apply: (s) => toggleLinePrefix(s, 'number'),
  },
  { id: 'link', label: 'Link', icon: Link, key: 'k', apply: insertLink },
];

/** "Bold (Ctrl+B)", or "Bold (⌘B)" on Apple devices. */
function actionLabel(action: Action): string {
  return action.key ? `${action.label} (${MOD}${action.key.toUpperCase()})` : action.label;
}

/**
 * Where a toolbar key moves focus, from button `current` of `count`, or `null` for a key the
 * toolbar doesn't use.
 */
function toolbarTarget(key: string, current: number, count: number): number | null {
  switch (key) {
    case 'ArrowRight':
      return (current + 1) % count;
    case 'ArrowLeft':
      return (current - 1 + count) % count;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}

/** Characters as the API counts them: "😀" is one, not two. */
function characterCount(text: string): number {
  return Array.from(text).length;
}

/**
 * A Markdown text area with a formatting toolbar (bold, italic, heading, lists, link), keyboard
 * shortcuts (Ctrl/⌘+B, I and K), and a Write / Preview switch that shows the text as readers will
 * see it, in a {@link MarkdownView} at the same height. The text area grows with the text up to
 * a maximum height, then scrolls.
 *
 * The toolbar's changes are plain text edits worked out by `markdownEditing.ts`; the editor
 * applies them and puts the selection back.
 */
export function MarkdownEditor({
  label,
  value,
  onChange,
  maxLength,
  error,
  hint,
  id: givenId,
  ref,
  placeholder,
}: MarkdownEditorProps) {
  const generatedId = useId();
  const id = givenId ?? generatedId;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const counterId = `${id}-counter`;
  const [mode, setMode] = useState<Mode>('write');
  /** The toolbar's one Tab stop (a roving tabIndex); the arrow keys move it. */
  const [activeAction, setActiveAction] = useState(0);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  /** The selection to restore once a toolbar edit has rendered. */
  const pendingSelection = useRef<[number, number] | null>(null);
  /** The writing area's height when switching to Preview, so the preview takes the same room. */
  const [previewHeight, setPreviewHeight] = useState<number | null>(null);

  const setTextarea = (element: HTMLTextAreaElement | null) => {
    textareaRef.current = element;
    if (typeof ref === 'function') ref(element);
    else if (ref) ref.current = element;
  };

  // Grow with the text (CSS caps it), and put back the selection after a toolbar edit.
  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = 'auto';
    textarea.style.height = `${textarea.scrollHeight + 2}px`;
    const selection = pendingSelection.current;
    if (selection) {
      pendingSelection.current = null;
      textarea.focus();
      textarea.setSelectionRange(selection[0], selection[1]);
    }
  }, [value, mode]);

  const apply = (action: Action) => {
    const textarea = textareaRef.current;
    if (!textarea || mode !== 'write') return;
    const next = action.apply({
      value,
      selectionStart: textarea.selectionStart,
      selectionEnd: textarea.selectionEnd,
    });
    pendingSelection.current = [next.selectionStart, next.selectionEnd];
    if (next.value === value) {
      textarea.focus();
      textarea.setSelectionRange(next.selectionStart, next.selectionEnd);
    } else {
      onChange(next.value);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
    const action = ACTIONS.find((candidate) => candidate.key === event.key.toLowerCase());
    if (!action) return;
    event.preventDefault();
    apply(action);
  };

  /**
   * The toolbar's keys: Left and Right move between the buttons (wrapping at the ends), Home and
   * End go to the first and last. Tab leaves the toolbar from wherever focus is.
   */
  const onToolbarKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = toolbarTarget(event.key, activeAction, ACTIONS.length);
    if (next === null) return;
    event.preventDefault();
    setActiveAction(next);
    toolbarRef.current?.querySelectorAll('button')[next]?.focus();
  };

  const changeMode = (next: Mode) => {
    if (next === 'preview') setPreviewHeight(textareaRef.current?.offsetHeight ?? null);
    setMode(next);
  };

  const count = characterCount(value);
  const over = maxLength !== undefined && count > maxLength;
  const describedBy =
    [hint && hintId, error && errorId, maxLength !== undefined && counterId]
      .filter(Boolean)
      .join(' ') || undefined;

  return (
    <div className={styles['markdown-editor']}>
      <label htmlFor={id} className={styles['markdown-editor__label']}>
        {label}
      </label>
      <div
        className={classNames(
          styles['markdown-editor__frame'],
          error && styles['markdown-editor__frame--invalid'],
        )}
      >
        <div className={styles['markdown-editor__toolbar']}>
          <div
            ref={toolbarRef}
            role="toolbar"
            aria-label="Formatting"
            aria-controls={id}
            onKeyDown={onToolbarKeyDown}
            className={styles['markdown-editor__actions']}
          >
            {ACTIONS.map((action, index) => (
              <IconButton
                key={action.id}
                tabIndex={index === activeAction ? 0 : -1}
                onFocus={() => setActiveAction(index)}
                icon={action.icon}
                label={actionLabel(action)}
                variant="ghost"
                size="sm"
                disabled={mode !== 'write'}
                aria-keyshortcuts={
                  action.key
                    ? `Control+${action.key.toUpperCase()} Meta+${action.key.toUpperCase()}`
                    : undefined
                }
                // Keep the text area's selection: a click mustn't move focus first.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => apply(action)}
              />
            ))}
          </div>
          <SegmentedControl
            label="Editor view"
            options={MODES}
            value={mode}
            onChange={changeMode}
          />
        </div>
        {mode === 'write' ? (
          <textarea
            ref={setTextarea}
            id={id}
            value={value}
            placeholder={placeholder}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={onKeyDown}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            className={styles['markdown-editor__input']}
          />
        ) : (
          <div
            className={styles['markdown-editor__preview']}
            style={previewHeight ? { minHeight: previewHeight } : undefined}
          >
            {value.trim() === '' ? (
              <p className={styles['markdown-editor__empty']}>Nothing to preview yet.</p>
            ) : (
              <MarkdownView markdown={value} />
            )}
          </div>
        )}
      </div>
      {(hint || error || maxLength !== undefined) && (
        <div className={styles['markdown-editor__footer']}>
          <div>
            {hint && (
              <p id={hintId} className={styles['markdown-editor__hint']}>
                {hint}
              </p>
            )}
            {error && (
              <p id={errorId} className={styles['markdown-editor__error']}>
                {error}
              </p>
            )}
          </div>
          {maxLength !== undefined && (
            <span
              id={counterId}
              className={classNames(
                styles['markdown-editor__counter'],
                over && styles['markdown-editor__counter--over'],
              )}
            >
              {count.toLocaleString('en-US')} / {maxLength.toLocaleString('en-US')}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
