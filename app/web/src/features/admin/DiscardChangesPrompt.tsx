import { useEffect, type RefObject } from 'react';
import { useBlocker } from 'react-router';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';

type DiscardChangesPromptProps = {
  /** Whether there are unsaved changes to lose. */
  dirty: boolean;
  /**
   * Set to true just before a navigation the form starts itself (the page for a person just
   * added), so that one goes ahead without asking. It's cleared as that navigation passes.
   */
  allowNextRef: RefObject<boolean>;
};

/**
 * "Discard your changes?" when leaving a form with unsaved changes: Cancel, the back link, a nav
 * item or the browser's Back all ask first, through React Router's navigation blocker. Leaving
 * the site or reloading gets the browser's own prompt instead.
 */
export function DiscardChangesPrompt({ dirty, allowNextRef }: DiscardChangesPromptProps) {
  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    if (allowNextRef.current) {
      // One navigation only: later ones ask again.
      allowNextRef.current = false;
      return false;
    }
    return dirty && currentLocation.pathname !== nextLocation.pathname;
  });

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  return (
    <ConfirmDialog
      open={blocker.state === 'blocked'}
      title="Discard your changes?"
      confirmLabel="Discard"
      cancelLabel="Keep editing"
      tone="danger"
      onConfirm={() => blocker.proceed?.()}
      onCancel={() => blocker.reset?.()}
    >
      Your changes to this employee haven&rsquo;t been saved.
    </ConfirmDialog>
  );
}
