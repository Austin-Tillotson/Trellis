// Turning a post's Markdown into plain text, for the excerpts in the feed and the dashboard. The
// lists and widgets show these instead of rendering Markdown, so they don't need the renderer.
// Pure functions, no database.

/** The longest excerpt, in characters, ellipsis included. */
export const EXCERPT_LENGTH = 160;

const ELLIPSIS = '…';

/**
 * Line-level syntax, removed from the start of each line: block quote markers, headings, list
 * markers (`-`, `*`, `+`, `1.`, `1)`) and task boxes, in any combination (`> - [ ] item`).
 */
const LINE_PREFIX = /^(?:\s*>)*\s*(?:#{1,6}\s+|[-*+]\s+(?:\[[ xX]\]\s+)?|\d{1,9}[.)]\s+)?/;

/** A table's separator row, such as `| --- | :---: |`. */
const TABLE_SEPARATOR = /^\s*\|?\s*:?-{1,}:?\s*(?:\|\s*:?-{1,}:?\s*)*\|?\s*$/;

/** A thematic break: three or more `-`, `*` or `_`, optionally spaced. */
const THEMATIC_BREAK = /^\s*(?:[-*_]\s*){3,}$/;

/** A code fence line: three or more backticks or tildes, with an optional language. */
const CODE_FENCE = /^\s*(?:`{3,}|~{3,})/;

/** A backslash escape of a Markdown punctuation character, such as `\*` or `\|`. */
const ESCAPE = /\\([\\`*_{}[\]()#+\-.!|~<>])/g;

/** Marks an escaped character while the syntax is removed: a private-use character. */
const HOLD = '\uE000';

/** An escaped character set aside by {@link ESCAPE}: its code point between two {@link HOLD}s. */
const HELD = new RegExp(`${HOLD}(\\d+)${HOLD}`, 'g');

/**
 * The text a reader would see, without Markdown syntax. Headings, emphasis, strikethrough, inline
 * code, list markers, block quotes and thematic breaks lose their markers; links keep their text
 * and images are dropped (posts never show them); tables keep their cells' text, without pipes or
 * the separator row; code blocks keep their code, without the fences; raw HTML tags are removed
 * (posts never render them). Whitespace, including line breaks, collapses to single spaces.
 *
 * It isn't a full Markdown parser: it's for short previews, and React escapes the result anyway.
 */
export function markdownToPlainText(markdown: string): string {
  const lines = markdown.split(/\r?\n/).flatMap((line) => {
    if (CODE_FENCE.test(line) || THEMATIC_BREAK.test(line) || TABLE_SEPARATOR.test(line)) {
      return [];
    }
    let text = line.replace(LINE_PREFIX, '');
    // A table row: cells separated by pipes (escaped pipes stay as text).
    if (/^\s*\|/.test(text) || /[^\\]\|/.test(text)) {
      text = text
        .replace(/^\s*\|/, '')
        .replace(/\|\s*$/, '')
        .split(/(?<!\\)\|/)
        .map((cell) => cell.trim())
        .filter(Boolean)
        .join(' ');
    }
    return [text];
  });

  return (
    lines
      .join('\n')
      // Backslash escapes are set aside first, so `\*` is never taken for emphasis, and put back
      // as the plain character at the end.
      .replace(ESCAPE, (_match, char: string) => `${HOLD}${char.codePointAt(0)}${HOLD}`)
      // Images first, so their `[alt](src)` part isn't taken for a link.
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      // Links keep their text; reference-style links too.
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\[([^\]]*)\]\[[^\]]*\]/g, '$1')
      // Link reference definitions: `[id]: https://...`.
      .replace(/^\s*\[[^\]]+\]:\s*\S+.*$/gm, '')
      // Autolinks keep their address.
      .replace(/<((?:https?:\/\/|mailto:)[^>\s]+)>/g, '$1')
      // Raw HTML tags.
      .replace(/<\/?[a-zA-Z][^>]*>/g, '')
      // Inline code keeps its text.
      .replace(/(`+)([^`]*?)\1/g, '$2')
      // Bold, italic and strikethrough markers, but not `*` or `_` inside words like snake_case.
      .replace(/(\*\*|__|~~)(?=\S)([\s\S]*?\S)\1/g, '$2')
      .replace(/(^|[^\w*])\*(?=\S)([^*]*?\S)\*(?!\w)/g, '$1$2')
      .replace(/(^|[^\w])_(?=\S)([^_]*?\S)_(?!\w)/g, '$1$2')
      .replace(HELD, (_match, code: string) => String.fromCodePoint(Number(code)))
      .replace(/\s+/g, ' ')
      .trim()
  );
}

/**
 * A short plain-text preview: {@link markdownToPlainText}, cut to at most `max` characters
 * (counted as characters, not UTF-16 code units). A cut text ends at a word boundary with "…";
 * a first word longer than the limit is cut mid-word.
 *
 * @param markdown - The post's body.
 * @param max - The longest result, ellipsis included. {@link EXCERPT_LENGTH} by default.
 */
export function excerpt(markdown: string, max = EXCERPT_LENGTH): string {
  const text = markdownToPlainText(markdown);
  const chars = Array.from(text);
  if (chars.length <= max) return text;

  const room = chars.slice(0, max - 1); // Leaves room for the ellipsis.
  // Cut at the last space, if the next character starts a new word; otherwise mid-word.
  const nextIsSpace = chars[max - 1] === ' ';
  const lastSpace = room.lastIndexOf(' ');
  const kept = nextIsSpace ? room : lastSpace > 0 ? room.slice(0, lastSpace) : room;
  return `${kept.join('').replace(/[\s,;:.!?-]+$/, '')}${ELLIPSIS}`;
}
