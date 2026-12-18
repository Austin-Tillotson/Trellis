// The Markdown packages (react-markdown, remark-gfm and what they pull in) are large, so they load
// only with the pages that show posts, never in the main bundle. Two rules keep it that way:
// only MarkdownView imports them, and nothing the dashboard loads up front imports MarkdownView
// (its widgets show the API's plain-text excerpts). The build output is checked by hand too.
import { describe, expect, it } from 'vitest';

const sources = import.meta.glob<string>(['./**/*.{ts,tsx}', '!./**/*.test.{ts,tsx}'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

const MARKDOWN_PACKAGES = /from\s+['"](?:react-markdown|remark-gfm)['"]/;
const MARKDOWN_VIEW = /from\s+['"][^'"]*\/MarkdownView['"]/;
const MARKDOWN_EDITOR = /from\s+['"][^'"]*\/MarkdownEditor['"]/;

describe('Markdown imports', () => {
  it('are checked across the app', () => {
    expect(Object.keys(sources)).toEqual(
      expect.arrayContaining([
        './components/ui/MarkdownView.tsx',
        './features/dashboard/DashboardPage.tsx',
        './features/dashboard/widgets.ts',
      ]),
    );
  });

  it('come only from MarkdownView', () => {
    const importers = Object.entries(sources)
      .filter(([, source]) => MARKDOWN_PACKAGES.test(source))
      .map(([path]) => path);
    expect(importers).toEqual(['./components/ui/MarkdownView.tsx']);
  });

  const dashboard = Object.entries(sources).filter(([path]) =>
    path.startsWith('./features/dashboard/'),
  );

  it.each(dashboard)('%s uses no Markdown view or editor', (_path, source) => {
    expect(source).not.toMatch(MARKDOWN_PACKAGES);
    expect(source).not.toMatch(MARKDOWN_VIEW);
    expect(source).not.toMatch(MARKDOWN_EDITOR);
  });
});
