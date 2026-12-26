import { type MouseEvent, useCallback, useId, useRef, useState } from 'react';
import { Outlet } from 'react-router';
import { useRefreshCountsWhenVisible, useViewer } from '../../features/viewer/useViewer';
import styles from './AppShell.module.css';
import { MobileNavDrawer } from './MobileNavDrawer';
import { OfflineBanner } from './OfflineBanner';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { useFocusPageHeading } from './useFocusPageHeading';

/**
 * The layout around every signed-in page: sidebar, sticky top bar, and the page in `<main>`.
 * Loads the signed-in person (the `me` query) once, for the sidebar and the account menu, and
 * asks again when the window comes back into view, so the nav badges (approvals, unread posts)
 * stay current.
 * Below 760px the sidebar moves into a drawer opened from the top bar. While the browser is
 * offline, a banner above the page says so. After a navigation from the nav, focus moves to the
 * new page's heading (`useFocusPageHeading`).
 */
export function AppShell() {
  const viewerState = useViewer();
  useRefreshCountsWhenVisible(viewerState);
  const [navOpen, setNavOpen] = useState(false);
  const closeNav = useCallback(() => setNavOpen(false), []);
  const drawerId = useId();
  const mainRef = useRef<HTMLElement>(null);
  useFocusPageHeading(mainRef);

  /** Moves focus to the page itself, past the sidebar and top bar, without changing the URL. */
  function skipToContent(event: MouseEvent) {
    event.preventDefault();
    mainRef.current?.focus();
  }

  return (
    <div className={styles['shell']}>
      <a href="#main" className={styles['shell__skip-link']} onClick={skipToContent}>
        Skip to content
      </a>
      <div className={styles['shell__sidebar']}>
        <Sidebar viewerState={viewerState} />
      </div>
      <MobileNavDrawer id={drawerId} open={navOpen} onClose={closeNav} viewerState={viewerState} />
      <div className={styles['shell__column']}>
        <Topbar
          viewer={viewerState.viewer}
          navOpen={navOpen}
          onOpenNav={() => setNavOpen(true)}
          drawerId={drawerId}
        />
        <main id="main" ref={mainRef} tabIndex={-1} className={styles['shell__content']}>
          <OfflineBanner />
          <Outlet />
        </main>
      </div>
    </div>
  );
}
