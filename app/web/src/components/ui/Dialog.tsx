import { X } from 'lucide-react';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  type MouseEvent,
  type ReactNode,
  type SyntheticEvent,
} from 'react';
import { classNames } from '../../lib/classNames';
import styles from './Dialog.module.css';
import { Icon } from './Icon';

export type DialogProps = {
  /** Whether the dialog is showing. The parent owns this and changes it in `onClose`. */
  open: boolean;
  /**
   * Called when the visitor asks to close: Escape, a click on the backdrop or the close button.
   * The dialog stays open until the parent sets `open` to false, so it can ask first ("Discard
   * changes?").
   */
  onClose: () => void;
  /** Shown as the dialog's `<h2>`, and its accessible name. */
  title: string;
  children: ReactNode;
  /** Buttons along the bottom, e.g. Cancel and Save. */
  footer?: ReactNode;
  /** Leaves out the body's padding, for content with its own, such as an employee profile. */
  flush?: boolean;
  /**
   * `wide` for roomier content, such as composing a post (`--dialog-width-wide`). On a small
   * screen either size is the screen's width less the margins.
   */
  size?: 'default' | 'wide';
  /** Replaces the centred placement (used by `Drawer`). */
  placementClassName?: string;
  /**
   * The id of text in the dialog that describes it (`aria-describedby`), so a screen reader reads
   * it on opening even when focus goes straight to a field, such as compose's demo notice.
   */
  describedBy?: string;
};

/**
 * A modal dialog, built on the native `<dialog>` element and `showModal()`.
 *
 * The browser does the hard parts: focus moves in and can't leave, the page behind is inert,
 * and it's drawn above everything with a backdrop. This component adds a title (which names it),
 * a close button, and closing on Escape or a backdrop click, all through `onClose`. When it
 * closes, focus goes back to whatever had it before (usually the button that opened it). The
 * content is only rendered while open, so a form inside starts fresh each time.
 *
 * On opening, focus goes to the first field in the body (the checked radio of a group). With no
 * field, it goes to the footer's safe button, marked `data-dialog-cancel` (Cancel, Keep editing),
 * and only then to Close. A dialog's content may still move it after, from its own effect.
 */
export function Dialog({
  open,
  onClose,
  title,
  children,
  footer,
  flush = false,
  size = 'default',
  placementClassName,
  describedBy,
}: DialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const openRef = useRef(open);
  /** Where focus was before opening, to put it back on close. */
  const openerRef = useRef<HTMLElement | null>(null);
  /** Whether the current click started on the backdrop (not a drag out of a text field). */
  const pressedBackdropRef = useRef(false);
  /** The parent was just asked about an Escape the browser may close the dialog for anyway. */
  const askedForUncancelableRef = useRef(false);

  // A layout effect, so the ref is current before any timer queued by `handleClose` runs.
  useLayoutEffect(() => {
    openRef.current = open;
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) {
        openerRef.current =
          document.activeElement instanceof HTMLElement ? document.activeElement : null;
        askedForUncancelableRef.current = false;
        dialog.showModal();
        focusInitialTarget(dialog);
      }
    } else {
      // The dialog may already be closed (the browser closed it and the parent agreed); focus
      // still goes back to the opener.
      if (dialog.open) dialog.close();
      if (openerRef.current?.isConnected) openerRef.current.focus();
      openerRef.current = null;
    }
  }, [open]);

  /**
   * Escape: let the parent decide instead of closing straight away.
   *
   * Browsers limit how often a page may stop Escape. When they won't (`cancelable` is false),
   * Chrome sometimes closes the dialog straight after and sometimes doesn't. The parent is asked
   * here either way, and `handleClose` doesn't ask again for a close that follows, so each
   * Escape asks once.
   */
  function handleCancel(event: SyntheticEvent<HTMLDialogElement>) {
    if (isFromNestedDialog(event)) return;
    if (event.cancelable) event.preventDefault();
    else askedForUncancelableRef.current = true;
    onClose();
  }

  /** A new key press is a new request, so it may be asked about again. */
  function handleKeyDown() {
    askedForUncancelableRef.current = false;
  }

  /**
   * The browser may close the dialog itself: Chrome, for one, won't let a page cancel a second
   * Escape unless the visitor clicked or typed in between. So the parent is told, as for any other
   * close request, and if it keeps `open` true (say "Keep editing" in a "Discard changes?"
   * confirm), the dialog is shown again, so the screen always matches `open`. The content is
   * rendered from `open`, so whatever was typed is still there.
   *
   * The check waits a task (`setTimeout`), giving the parent time to answer, including through
   * a `window.confirm`, and React time to re-render.
   *
   * If `handleCancel` already asked about the Escape behind this close, the parent isn't asked
   * again; the dialog is still shown again if the parent kept it open.
   */
  function handleClose(event: SyntheticEvent<HTMLDialogElement>) {
    if (isFromNestedDialog(event) || !openRef.current) return;
    if (askedForUncancelableRef.current) askedForUncancelableRef.current = false;
    else onClose();
    setTimeout(() => {
      const dialog = dialogRef.current;
      if (openRef.current && dialog?.isConnected && !dialog.open) dialog.showModal();
    }, 0);
  }

  function handleMouseDown(event: MouseEvent<HTMLDialogElement>) {
    pressedBackdropRef.current = event.target === event.currentTarget;
  }

  /** The dialog element itself is only the target when the click lands on its backdrop. */
  function handleClick(event: MouseEvent<HTMLDialogElement>) {
    if (event.target === event.currentTarget && pressedBackdropRef.current) onClose();
    pressedBackdropRef.current = false;
  }

  return (
    <dialog
      ref={dialogRef}
      className={classNames(
        styles['dialog'],
        placementClassName ?? styles['dialog--centred'],
        !placementClassName && size === 'wide' && styles['dialog--wide'],
      )}
      aria-labelledby={titleId}
      aria-describedby={describedBy}
      onCancel={handleCancel}
      onClose={handleClose}
      onKeyDown={handleKeyDown}
      onMouseDown={handleMouseDown}
      onClick={handleClick}
    >
      {open && (
        <div className={styles['dialog__surface']}>
          <header className={styles['dialog__header']}>
            <h2 id={titleId} className={styles['dialog__title']}>
              {title}
            </h2>
            <button
              type="button"
              className={styles['dialog__close']}
              aria-label="Close"
              data-dialog-close
              onClick={onClose}
            >
              <Icon icon={X} />
            </button>
          </header>
          <div
            data-dialog-body
            className={classNames(styles['dialog__body'], flush && styles['dialog__body--flush'])}
          >
            {children}
          </div>
          {footer && <footer className={styles['dialog__footer']}>{footer}</footer>}
        </div>
      )}
    </dialog>
  );
}

/**
 * Whether a `cancel` or `close` event came from another dialog opened inside this one (say, Edit
 * profile over the profile drawer). The browser doesn't bubble these events, but React passes
 * them up through the components, so without this check closing the inner dialog would close
 * this one too.
 */
function isFromNestedDialog(event: SyntheticEvent<HTMLDialogElement>): boolean {
  return event.target !== event.currentTarget;
}

const FIELD =
  'input:not([type="hidden"]):not(:disabled), select:not(:disabled), textarea:not(:disabled)';

/**
 * Where focus starts in a just-opened dialog: the first field in its body, else the footer's
 * safe button, else Close.
 */
function focusInitialTarget(dialog: HTMLDialogElement) {
  const field = dialog.querySelector('[data-dialog-body]')?.querySelector<HTMLElement>(FIELD);
  const target = field
    ? checkedRadioOf(field, dialog)
    : (dialog.querySelector<HTMLElement>('[data-dialog-cancel]') ??
      dialog.querySelector<HTMLElement>('[data-dialog-close]'));
  target?.focus();
}

/** For a radio, the checked one in its group, which is the one Tab reaches; else the field. */
function checkedRadioOf(field: HTMLElement, dialog: HTMLDialogElement): HTMLElement {
  if (!(field instanceof HTMLInputElement) || field.type !== 'radio') return field;
  const checked = [...dialog.querySelectorAll('input[type="radio"]')].find(
    (radio) => radio instanceof HTMLInputElement && radio.name === field.name && radio.checked,
  );
  return checked instanceof HTMLElement ? checked : field;
}
