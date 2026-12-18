// Which URLs a post's links may use. Kept apart from MarkdownLink so it's a plain, tested
// function (and the component file exports only components).

/** Browsers drop tabs and line breaks inside a URL, so `/\t/evil` would act as `//evil`. */
const IGNORED_BY_BROWSERS = /[\t\n\r]/g;

/**
 * A path starting `//host` or `/\host`, which browsers treat as another site. Also their
 * percent-encoded forms: the Markdown parser encodes `\` as `%5C` before we see it, and though
 * browsers read `/%5Chost` as a path on this site, no post needs one, so it's dropped too.
 */
const SECOND_SLASH = /^\/(?:[/\\]|%2f|%5c)/i;

/** A web or email address: the only schemes a post may link to. */
const ALLOWED_SCHEME = /^(?:https?|mailto):/i;

/**
 * The URL a post's link or image may use, or `null` to drop it. Allowed: `http:`, `https:` and
 * `mailto:` (any case, spaces trimmed), in-app paths starting with one `/` (never `//` or `/\`,
 * which browsers treat as another site), and `#fragment`. Everything else (`javascript:`,
 * `data:`, `irc:`, `//host`, a bare `foo/bar` that would resolve against the current page) is
 * dropped, and the link then shows as plain text.
 *
 * Used as react-markdown's `urlTransform`, instead of its default, which also allows irc, xmpp
 * and every relative URL.
 */
export function safeMarkdownUrl(url: string): string | null {
  const value = url.trim().replace(IGNORED_BY_BROWSERS, '');
  if (value === '') return null;
  if (value.startsWith('#')) return value;
  if (value.startsWith('/')) return SECOND_SLASH.test(value) ? null : value;
  return ALLOWED_SCHEME.test(value) ? value : null;
}
