import type { ReactNode } from 'react';
import { Button } from './Button';
import { Dialog } from './Dialog';

type ConfirmDialogProps = {
  /** Whether it's showing. The parent owns this, and closes it in `onConfirm` or `onCancel`. */
  open: boolean;
  /** The question, e.g. "Discard this post?". Also the dialog's accessible name. */
  title: string;
  /** What happens if they confirm, e.g. "Your changes won't be saved." */
  children?: ReactNode;
  /** The confirm button, e.g. "Discard" or "Delete post". */
  confirmLabel: string;
  /** The cancel button. "Cancel" unless the question reads better with another ("Keep editing"). */
  cancelLabel?: string;
  /** `danger` for something that destroys work or data; `primary` otherwise. */
  tone?: 'danger' | 'primary';
  onConfirm: () => void;
  /** Called by the cancel button, Escape, a backdrop click or the close button. */
  onCancel: () => void;
  /**
   * While the confirmed action runs: the confirm button shows a spinner and both buttons are
   * disabled, and closing is ignored, so it can't be cancelled halfway.
   */
  busy?: boolean;
};

/**
 * A short yes-or-no question in a modal {@link Dialog}: "Delete this post?" with Cancel and
 * Delete. Opening it moves focus to the cancel button, the safe action, and closing puts focus
 * back where it was, as for any dialog.
 */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  cancelLabel = 'Cancel',
  tone = 'primary',
  onConfirm,
  onCancel,
  busy = false,
}: ConfirmDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!busy) onCancel();
      }}
      title={title}
      footer={
        <>
          <Button onClick={onCancel} disabled={busy} data-dialog-cancel>
            {cancelLabel}
          </Button>
          <Button variant={tone} loading={busy} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
    </Dialog>
  );
}
