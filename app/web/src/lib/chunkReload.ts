// Recovers from stale deploys. Each deploy replaces the hashed files in /assets, so a tab opened
// before it asks for page code that's no longer there. CloudFront answers the missing file with
// index.html, the browser refuses that as a script, and the dynamic import() fails. Reloading
// picks up the new index.html and the files it points to.
//
// The reload starts from the route error page (pages/RouteErrorPage.tsx), not from Vite's
// `vite:preloadError` event: that event fires while the import fails, before React Router has
// moved to the new URL, so reloading there would reopen the page being left. Every dynamic import
// in the app is a page under the router, so the error page sees every failure.

/** The `sessionStorage` key holding when this tab last reloaded for a failed chunk (ms). */
export const CHUNK_RELOAD_KEY = 'trellis:chunk-reload-at';

/** No second automatic reload within this long of the first, so a broken deploy can't loop. */
export const CHUNK_RELOAD_WINDOW_MS = 60_000;

/**
 * How each browser words a failed dynamic import, plus Vite's own message for a stylesheet it
 * couldn't preload alongside one. Chrome and Edge, Firefox, Safari, then Vite.
 */
const CHUNK_ERROR_PATTERNS = [
  /failed to fetch dynamically imported module/i,
  /error loading dynamically imported module/i,
  /importing a module script failed/i,
  /unable to preload css/i,
];

/** Whether `error` is a failed load of page code (a missing chunk), not a bug in the page. */
export function isChunkLoadError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return CHUNK_ERROR_PATTERNS.some((pattern) => pattern.test(error.message));
}

/**
 * Whether to reload automatically now: yes if this tab hasn't reloaded for a failed chunk, or
 * did so at least {@link CHUNK_RELOAD_WINDOW_MS} ago.
 *
 * @param lastReloadAt - When the last automatic reload happened (ms), or `null` if never.
 * @param now - The current time (ms).
 */
export function shouldReloadNow(lastReloadAt: number | null, now: number): boolean {
  return lastReloadAt === null || now - lastReloadAt >= CHUNK_RELOAD_WINDOW_MS;
}

/** Reads the last automatic reload's time. Anything unreadable counts as never. */
function readLastReload(): number | null {
  try {
    const value = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    // Storage blocked (some privacy modes): treat as never, at the cost of no loop guard there.
    return null;
  }
}

function writeLastReload(at: number): void {
  try {
    sessionStorage.setItem(CHUNK_RELOAD_KEY, String(at));
  } catch {
    // See readLastReload.
  }
}

/** Set once a reload has been asked for, so a second error page (or StrictMode's second call)
    doesn't ask again, and the reload's own record doesn't stop it. */
let reloadPending = false;

/** Reloads the page: what reloadForChunkError does unless a test passes a stand-in. */
function reloadPage(): void {
  window.location.reload();
}

/**
 * Reloads the page once for a failed chunk, unless it already did within the last minute.
 *
 * @param reload - What reloading means; only tests pass this.
 * @returns `true` if a reload is under way (now or from an earlier call), `false` if the guard
 *   stopped it, in which case the caller should say the app was updated and offer Reload.
 */
export function reloadForChunkError(reload: () => void = reloadPage): boolean {
  if (reloadPending) return true;
  const now = Date.now();
  if (!shouldReloadNow(readLastReload(), now)) return false;
  writeLastReload(now);
  reloadPending = true;
  reload();
  return true;
}

/** Forgets a pending reload. For tests only. */
export function resetChunkReloadForTest(): void {
  reloadPending = false;
}
