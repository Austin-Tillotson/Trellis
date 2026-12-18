// Router state that moves focus when the page changes under the reader: opening a post from the
// feed (on narrow screens the post replaces the feed) or saving one in the compose dialog focuses
// its title, and "← Announcements" focuses the item it came from. Only for a navigation just
// made in the app: a reload or Back (a POP) keeps the browser's focus, even though the state
// survives in history.
import { NavigationType, useLocation, useNavigationType } from 'react-router';

/** Set by a feed item's link. */
export type FromFeedState = { fromFeed: true };

/** Set by the post's "← Announcements" link: the post being left. */
export type BackToFeedState = { returnTo: string };

export const FROM_FEED: FromFeedState = { fromFeed: true };

/**
 * Set by the compose dialog's navigation after a save. It counts as opening the post, and also
 * moves focus when the post saved is the one already open (each save is a new `location.key`).
 */
export type SavedState = FromFeedState & { saved: true };

export const SAVED: SavedState = { fromFeed: true, saved: true };

/** The state of a link just followed (PUSH or REPLACE), or `undefined` after a reload or Back. */
function useFollowedState(): unknown {
  const location = useLocation();
  const type = useNavigationType();
  return type === NavigationType.Pop ? undefined : (location.state as unknown);
}

/** Whether this page was reached by following a feed item's link. */
export function useOpenedFromFeed(): boolean {
  const state = useFollowedState();
  return typeof state === 'object' && state !== null && 'fromFeed' in state;
}

/** The navigation's key when it was a save just made (a new key for each save), else `undefined`. */
export function useSaveKey(): string | undefined {
  const { key } = useLocation();
  const state = useFollowedState();
  return typeof state === 'object' && state !== null && 'saved' in state ? key : undefined;
}

/** The post "← Announcements" was followed from, if it was. */
export function useReturnedFrom(): string | undefined {
  const state = useFollowedState();
  if (typeof state !== 'object' || state === null || !('returnTo' in state)) return undefined;
  return typeof state.returnTo === 'string' ? state.returnTo : undefined;
}
