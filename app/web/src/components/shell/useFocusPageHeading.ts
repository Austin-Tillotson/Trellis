import { type RefObject, useEffect, useRef } from 'react';
import { useLocation } from 'react-router';

/** How long to wait for the new page's `h1`, e.g. while a lazy page loads. */
const WAIT_FOR_HEADING_MS = 5000;

/**
 * After a navigation to another page (a new pathname), moves focus to the page's `h1` when focus
 * was left outside `<main>`: on a sidebar or drawer link, the top bar's menu button (where the
 * drawer hands it back on closing), or `<body>` (the link that had it is gone). A screen reader
 * then reads the new page's name, and Tab starts from the page.
 *
 * Pages that place focus themselves keep their own rule, because their focus is already inside
 * `<main>`: the profile panel's heading, an announcement's title, the org chart's tree. While a
 * dialog has focus it waits, so the nav drawer can close and hand focus back first. Changes to
 * the query string alone (filters, tabs) don't count, nor does the first page load.
 */
export function useFocusPageHeading(mainRef: RefObject<HTMLElement | null>) {
  const { pathname } = useLocation();
  const firstRender = useRef(true);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const main = mainRef.current;
    if (!main) return;

    const observer = new MutationObserver(check);
    const stop = () => {
      observer.disconnect();
      document.removeEventListener('focusin', check);
      clearTimeout(timer);
    };
    const timer = setTimeout(stop, WAIT_FOR_HEADING_MS);

    /** Moves focus to the heading if it was left behind; stops once there's nothing left to do. */
    function check() {
      const active = document.activeElement;
      // The page placed focus itself, or the visitor moved on into it.
      if (active && active !== document.body && main?.contains(active)) return stop();
      // A dialog still has it, e.g. the nav drawer before it closes and hands focus back.
      if (active?.closest('dialog[open]')) return;
      const heading = main?.querySelector('h1');
      if (!heading) return;
      // Focusable from script only, never from Tab.
      if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;
      heading.focus();
      stop();
    }

    observer.observe(main, { childList: true, subtree: true });
    document.addEventListener('focusin', check);
    check();
    return stop;
  }, [pathname, mainRef]);
}
