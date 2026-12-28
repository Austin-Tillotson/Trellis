import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CHUNK_RELOAD_KEY,
  CHUNK_RELOAD_WINDOW_MS,
  isChunkLoadError,
  reloadForChunkError,
  resetChunkReloadForTest,
  shouldReloadNow,
} from './chunkReload';

afterEach(() => {
  sessionStorage.clear();
  resetChunkReloadForTest();
  vi.useRealTimers();
});

describe('isChunkLoadError', () => {
  it.each([
    'Failed to fetch dynamically imported module: https://x.test/assets/AdminEmployeesPage-abc.js',
    'error loading dynamically imported module: https://x.test/assets/OrgChartView-abc.js',
    'Importing a module script failed.',
    'Unable to preload CSS for /assets/ApprovalsView-abc.css',
  ])('recognises "%s"', (message) => {
    expect(isChunkLoadError(new TypeError(message))).toBe(true);
  });

  it('ignores other errors and things that are not errors', () => {
    expect(isChunkLoadError(new Error("Cannot read properties of undefined (reading 'id')"))).toBe(
      false,
    );
    expect(isChunkLoadError('Failed to fetch dynamically imported module')).toBe(false);
    expect(isChunkLoadError(new Response(null, { status: 404 }))).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
  });
});

describe('shouldReloadNow', () => {
  it('reloads when this tab never has', () => {
    expect(shouldReloadNow(null, 1_000)).toBe(true);
  });

  it('waits a minute after the last automatic reload', () => {
    expect(shouldReloadNow(1_000, 1_000 + CHUNK_RELOAD_WINDOW_MS - 1)).toBe(false);
    expect(shouldReloadNow(1_000, 1_000 + CHUNK_RELOAD_WINDOW_MS)).toBe(true);
  });
});

describe('reloadForChunkError', () => {
  it('reloads once and records when, then only reports the pending reload', () => {
    vi.useFakeTimers({ now: 5_000_000 });
    const reload = vi.fn();
    expect(reloadForChunkError(reload)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem(CHUNK_RELOAD_KEY)).toBe('5000000');

    expect(reloadForChunkError(reload)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("doesn't reload again within a minute of the last time, as after the reload", () => {
    vi.useFakeTimers({ now: 5_000_000 });
    sessionStorage.setItem(CHUNK_RELOAD_KEY, String(5_000_000 - 10_000));
    const reload = vi.fn();
    expect(reloadForChunkError(reload)).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it('reloads again once the minute has passed, and treats a garbled time as never', () => {
    vi.useFakeTimers({ now: 5_000_000 });
    sessionStorage.setItem(CHUNK_RELOAD_KEY, String(5_000_000 - CHUNK_RELOAD_WINDOW_MS));
    const reload = vi.fn();
    expect(reloadForChunkError(reload)).toBe(true);

    resetChunkReloadForTest();
    sessionStorage.setItem(CHUNK_RELOAD_KEY, 'soon');
    expect(reloadForChunkError(reload)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });
});
