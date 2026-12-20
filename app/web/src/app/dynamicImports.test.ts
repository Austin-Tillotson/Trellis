// Every dynamic import() must be a route's `lazy()` or go through `lazyPage` (see router.tsx), so
// a chunk that fails to load after a deploy always reaches a route error page.
import { describe, expect, it } from 'vitest';

const sources = import.meta.glob<string>(
  ['../**/*.{ts,tsx}', '!../**/*.test.{ts,tsx}', '!../gql/**'],
  {
    query: '?raw',
    import: 'default',
    eager: true,
  },
);

/** A dynamic import of a module: `import('...')`. Comments mentioning `import()` don't match. */
const DYNAMIC_IMPORT = /\bimport\s*\(\s*['"`]/g;

/** Where each dynamic import in `source` starts. */
function importsIn(source: string): number[] {
  return [...source.matchAll(DYNAMIC_IMPORT)].map((match) => match.index);
}

/**
 * Whether the import at `index` sits in a route's `lazy: async () => ...` or a `lazyPage(...)`
 * call: the nearest of those before it comes after the end of the previous object or call.
 */
function isRouteLoad(source: string, index: number): boolean {
  const before = source.slice(Math.max(0, index - 200), index);
  const opener = Math.max(before.lastIndexOf('lazy: async'), before.lastIndexOf('lazyPage('));
  const closer = Math.max(before.lastIndexOf('},'), before.lastIndexOf(');'));
  return opener > closer;
}

describe('dynamic imports', () => {
  it('are found by this test', () => {
    expect(Object.keys(sources)).toContain('./router.tsx');
    expect(importsIn(sources['./router.tsx']!).length).toBeGreaterThan(0);
  });

  it('has no dynamic import outside router.tsx', () => {
    const offenders = Object.entries(sources)
      .filter(([path, source]) => path !== './router.tsx' && importsIn(source).length > 0)
      .map(([path]) => path);
    expect(offenders).toEqual([]);
  });

  it('in router.tsx are all route lazy() or lazyPage loads', () => {
    const source = sources['./router.tsx']!;
    const stray = importsIn(source).filter((index) => !isRouteLoad(source, index));
    expect(stray.map((index) => source.slice(index, source.indexOf(')', index) + 1))).toEqual([]);
  });
});
