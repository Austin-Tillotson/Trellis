import type { MouseEvent, RefObject } from 'react';

/** The regions a Retry belongs to, nearest first: a widget, card, panel or the page. */
const REGION = 'section, article, aside, [role="region"], dialog, main';

/** How long to watch for the Retry button to go; a retry that takes longer leaves focus alone. */
const WATCH_MS = 30_000;

/**
 * Wraps a Retry button's handler so focus isn't lost when the retry works. A successful retry
 * removes the button (the error is replaced by the content), and focus would fall to `<body>`;
 * instead it moves to the region's heading, or to the region itself if it has none (3.2.3).
 *
 * Only when focus was on the button, and only if focus has nowhere else to be when the button
 * goes. The region is the nearest section, card or panel around the button, or `container`.
 */
export function useFocusAfterRetry(
  onRetry: (() => void) | undefined,
  container?: RefObject<HTMLElement | null>,
) {
  return (event: MouseEvent<HTMLElement>) => {
    const button = event.currentTarget;
    if (document.activeElement === button) {
      const region = container?.current ?? button.closest<HTMLElement>(REGION);
      if (region) watchForRetryToFinish(button, region);
    }
    onRetry?.();
  };
}

function watchForRetryToFinish(button: HTMLElement, region: HTMLElement) {
  const observer = new MutationObserver(() => {
    if (button.isConnected) return;
    stop();
    const active = document.activeElement;
    if ((!active || active === document.body) && region.isConnected) focusRegion(region);
  });
  const timer = setTimeout(() => stop(), WATCH_MS);
  function stop() {
    observer.disconnect();
    clearTimeout(timer);
  }
  observer.observe(document.body, { childList: true, subtree: true });
}

/** Focuses the region's first heading, or the region; focusable from script only. */
function focusRegion(region: HTMLElement) {
  const target = region.querySelector<HTMLElement>('h1, h2, h3, h4, h5, h6') ?? region;
  if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
  target.focus();
}
