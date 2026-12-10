// Vitest setup for the web workspace: DOM matchers, per-test cleanup and shared mocks.
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// The login page's animated background needs canvas and ResizeObserver, which jsdom doesn't have.
// It's purely decorative, so every test renders nothing in its place.
vi.mock('../features/auth/LoginBackground', () => ({ LoginBackground: () => null }));

// jsdom has <dialog> but not its modal methods (used by the mobile nav drawer). These stand-ins
// only toggle `open` and fire `close`; focus trapping and Escape are the browser's job.
if (!Object.hasOwn(HTMLDialogElement.prototype, 'showModal')) {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    if (!this.open) return;
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
}

// jsdom has no matchMedia. Tests run as a wide screen that never changes size.
if (typeof window.matchMedia !== 'function') {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) =>
      ({
        matches: false,
        media: query,
        onchange: null,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        addListener: () => undefined,
        removeListener: () => undefined,
        dispatchEvent: () => false,
      }) satisfies MediaQueryList,
  });
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});
