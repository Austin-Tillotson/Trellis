// The signed-in session, kept in localStorage so it survives refreshes and is shared by every tab.
//
// The tokens belong to shared demo accounts, so the usual XSS concern with localStorage is an
// accepted trade-off here (see the README). This module is a tiny external store: React reads it
// with useSyncExternalStore (AuthProvider), and the Apollo links read it directly.

export type Session = {
  /** Cognito (or local-mode) access token, sent as `Authorization: Bearer …`. */
  accessToken: string;
  /** ISO timestamp after which the token is no longer accepted. */
  expiresAt: string;
};

const STORAGE_KEY = 'trellis.session';
const listeners = new Set<() => void>();

// readSession() must return the same object until the stored value changes, or React re-renders
// forever, so the parsed session is cached against the raw string it came from.
let cachedRaw: string | null = null;
let cachedSession: Session | null = null;

/**
 * Checks that a value has the session's shape, and keeps only the session's fields.
 * Used for both the sign-in response and what's read back from storage.
 *
 * @returns The session, or `null` if a field is missing or of the wrong type.
 */
export function toSession(value: unknown): Session | null {
  if (typeof value !== 'object' || value === null) return null;
  const { accessToken, expiresAt } = value as Partial<Record<keyof Session, unknown>>;
  if (typeof accessToken !== 'string' || typeof expiresAt !== 'string') return null;
  return { accessToken, expiresAt };
}

function parseSession(raw: string | null): Session | null {
  if (!raw) return null;
  try {
    return toSession(JSON.parse(raw));
  } catch {
    return null;
  }
}

/**
 * Returns the stored session, or `null` if there is none or it's unreadable or expired.
 * Expiry is checked when the stored value is first read (e.g. on page load); a token that expires
 * later is caught by the API answering 401.
 */
export function readSession(): Session | null {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    const session = parseSession(raw);
    cachedSession = session && Date.parse(session.expiresAt) > Date.now() ? session : null;
  }
  return cachedSession;
}

function notify(): void {
  for (const listener of listeners) listener();
}

/** Stores a new session and tells every subscriber. */
export function saveSession(session: Session): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  notify();
}

/** Removes the session (signs out) and tells every subscriber. */
export function clearSession(): void {
  localStorage.removeItem(STORAGE_KEY);
  notify();
}

/**
 * Calls `listener` whenever the session changes, in this tab or another one.
 *
 * @returns A function that stops listening.
 */
export function subscribeToSession(listener: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) listener();
  };
  listeners.add(listener);
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

/** Deletes a stored session that is expired or unreadable. Called once when the app loads. */
export function discardStaleSession(): void {
  if (localStorage.getItem(STORAGE_KEY) !== null && !readSession()) clearSession();
}
