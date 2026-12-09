// Vitest setup for the web workspace: DOM matchers, per-test cleanup and shared mocks.
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// The login page's animated background needs canvas and ResizeObserver, which jsdom doesn't have.
// It's purely decorative, so every test renders nothing in its place.
vi.mock('../features/auth/LoginBackground', () => ({ LoginBackground: () => null }));

afterEach(() => {
  cleanup();
  localStorage.clear();
});
