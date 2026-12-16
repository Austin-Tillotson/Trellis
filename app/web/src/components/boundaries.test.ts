// The shared UI kit, employee and time off components are reused by every feature, so they must not
// depend on any one feature. (The app shell is different: it's built around the signed-in viewer.)
import { describe, expect, it } from 'vitest';

const sources = import.meta.glob<string>(
  ['./ui/**/*.{ts,tsx}', './employee/**/*.{ts,tsx}', './time-off/**/*.{ts,tsx}'],
  {
    query: '?raw',
    import: 'default',
    eager: true,
  },
);

describe('shared components', () => {
  it('are found by this test', () => {
    expect(Object.keys(sources)).toEqual(
      expect.arrayContaining([
        './ui/Dialog.tsx',
        './employee/PersonSummary.tsx',
        './time-off/AbsencePill.tsx',
      ]),
    );
  });

  it.each(Object.entries(sources))('%s imports nothing from features/', (_path, source) => {
    expect(source).not.toMatch(/from\s+['"][^'"]*features\//);
  });
});
