import { X } from 'lucide-react';
import { type MouseEvent, useEffect, useRef } from 'react';
import type { ViewerState } from '../../features/viewer/useViewer';
import { Icon } from '../ui/Icon';
import styles from './MobileNavDrawer.module.css';
import { Sidebar } from './Sidebar';

/**
 * Small screens, where the drawer replaces the sidebar. 760px is also in AppShell.module.css
 * (sidebar hidden) and Topbar.module.css (menu button shown); change all three together.
 */
const SMALL_SCREEN = '(max-width: 760px)';

type MobileNavDrawerProps = {
  id: string;
  open: boolean;
  onClose: () => void;
  viewerState: ViewerState;
};

/**
 * The sidebar as a slide-over drawer, for screens under 760px.
 *
 * A native modal `<dialog>`, so the browser handles the hard parts: focus moves into it and stays
 * there, the page behind can't be reached, Escape closes it, and focus goes back to the menu
 * button afterwards. It also closes when a link is followed, the backdrop is clicked, or the
 * screen gets wide enough for the normal sidebar.
 */
export function MobileNavDrawer({ id, open, onClose, viewerState }: MobileNavDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const query = window.matchMedia(SMALL_SCREEN);
    const closeWhenWide = () => {
      if (!query.matches) onClose();
    };
    query.addEventListener('change', closeWhenWide);
    return () => query.removeEventListener('change', closeWhenWide);
  }, [open, onClose]);

  /** The dialog itself is only the target when the click lands on its backdrop. */
  function closeOnBackdropClick(event: MouseEvent<HTMLDialogElement>) {
    if (event.target === event.currentTarget) onClose();
  }

  return (
    <dialog
      ref={dialogRef}
      id={id}
      className={styles['nav-drawer']}
      aria-label="Navigation"
      onClose={onClose}
      onClick={closeOnBackdropClick}
    >
      <button
        type="button"
        className={styles['nav-drawer__close']}
        aria-label="Close navigation"
        onClick={onClose}
      >
        <Icon icon={X} />
      </button>
      {/* Rendered only while open, so the page never holds a second, hidden copy of the nav. */}
      {open && <Sidebar viewerState={viewerState} onNavigate={onClose} />}
    </dialog>
  );
}
