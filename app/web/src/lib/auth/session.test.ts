import { describe, expect, it, vi } from 'vitest';
import { validSession } from '../../test/auth';
import {
  clearSession,
  discardStaleSession,
  readSession,
  saveSession,
  subscribeToSession,
  toSession,
} from './session';

describe('session', () => {
  it('saves, reads and clears a session, notifying subscribers', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeToSession(listener);
    const session = validSession();

    saveSession(session);
    expect(readSession()).toEqual(session);
    expect(readSession()).toBe(readSession()); // stable, as useSyncExternalStore needs

    clearSession();
    expect(readSession()).toBeNull();
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
  });

  it('ignores and discards an expired session', () => {
    saveSession({ accessToken: 'old', expiresAt: '2020-01-01T00:00:00.000Z' });
    expect(readSession()).toBeNull();
    discardStaleSession();
    expect(localStorage.length).toBe(0);
  });

  it('ignores unreadable data', () => {
    localStorage.setItem('trellis.session', '{not json');
    expect(readSession()).toBeNull();
    localStorage.setItem('trellis.session', JSON.stringify({ accessToken: 1 }));
    expect(readSession()).toBeNull();
  });

  it('accepts only values with the session shape, keeping just its fields', () => {
    const session = validSession();
    expect(toSession({ ...session, refreshToken: 'extra' })).toEqual(session);
    expect(toSession({ expiresAt: session.expiresAt })).toBeNull();
    expect(toSession(null)).toBeNull();
    expect(toSession('token')).toBeNull();
  });
});
