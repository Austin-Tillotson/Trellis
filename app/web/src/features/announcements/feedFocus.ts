// Router state that moves focus when the feed and a post replace each other (narrow screens):
// opening a post from the feed focuses its title, and "← Announcements" focuses the item it
// came from. Only for a link followed in the app: a reload or Back (a POP) keeps the browser's
// focus, even though the state survives in history.
import { NavigationType, useLocation, useNavigationType } from 'react-router';

/** Set by a feed item's link. */
export type FromFeedState = { fromFeed: true };

/** Set by the post's "← Announcements" link: the post being left. */
export type BackToFeedState = { returnTo: string };

export const FROM_FEED: FromFeedState = { fromFeed: true };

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

/** The post "← Announcements" was followed from, if it was. */
export function useReturnedFrom(): string | undefined {
  const state = useFollowedState();
  if (typeof state !== 'object' || state === null || !('returnTo' in state)) return undefined;
  return typeof state.returnTo === 'string' ? state.returnTo : undefined;
}
