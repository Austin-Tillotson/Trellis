// The Markdown editor's toolbar actions, as pure functions over the text and its selection. Each
// takes the textarea's value and selection and returns the new ones, so the toolbar is tested
// without a DOM and the editor only applies the result.

/** A textarea's text and selection (`selectionStart === selectionEnd` is a caret). */
export type EditState = {
  value: string;
  selectionStart: number;
  selectionEnd: number;
};

/** The placeholders inserted when nothing is selected, then selected so typing replaces them. */
export const PLACEHOLDER = {
  bold: 'bold text',
  italic: 'italic text',
  heading: 'Heading',
  listItem: 'List item',
  linkText: 'link text',
  url: 'https://',
} as const;

/**
 * Wraps the selection in `marker` (`**` for bold, `_` for italic), or unwraps it if it's already
 * wrapped, so the button toggles. Spaces at the edges of the selection stay outside the markers
 * (`** bold**` isn't bold in Markdown). With nothing selected, it inserts the marker around a
 * placeholder and selects the placeholder.
 *
 * @param placeholder - What to insert with nothing selected, e.g. "bold text".
 */
export function wrapSelection(state: EditState, marker: string, placeholder: string): EditState {
  const { value, selectionStart: start, selectionEnd: end } = state;
  const selected = value.slice(start, end);

  // Already wrapped, with the markers just outside the selection: remove them.
  if (
    value.slice(start - marker.length, start) === marker &&
    value.slice(end, end + marker.length) === marker &&
    !isLongerMarker(value, start - marker.length, end + marker.length, marker)
  ) {
    return {
      value: value.slice(0, start - marker.length) + selected + value.slice(end + marker.length),
      selectionStart: start - marker.length,
      selectionEnd: end - marker.length,
    };
  }
  // Markers inside the selection ("**bold**" selected whole): remove them.
  if (
    selected.length >= 2 * marker.length &&
    selected.startsWith(marker) &&
    selected.endsWith(marker)
  ) {
    const inner = selected.slice(marker.length, selected.length - marker.length);
    return {
      value: value.slice(0, start) + inner + value.slice(end),
      selectionStart: start,
      selectionEnd: start + inner.length,
    };
  }

  const leading = selected.length - selected.trimStart().length;
  // A selection of only spaces keeps them all before the inserted placeholder.
  const trailing = leading === selected.length ? 0 : selected.length - selected.trimEnd().length;
  const text = selected.trim() || placeholder;
  const before = value.slice(0, start) + selected.slice(0, leading);
  const after = selected.slice(selected.length - trailing) + value.slice(end);
  const textStart = before.length + marker.length;
  return {
    value: before + marker + text + marker + after,
    selectionStart: textStart,
    selectionEnd: textStart + text.length,
  };
}

/**
 * Whether the markers found around a selection are part of a longer run, e.g. the `*` of `**` when
 * unwrapping italic `*`. Then they belong to something else and aren't removed.
 */
function isLongerMarker(value: string, open: number, close: number, marker: string): boolean {
  const char = marker[0];
  return value[open - 1] === char || value[close] === char;
}

/** The kinds of line prefix the toolbar toggles. */
export type LinePrefix = 'heading' | 'bullet' | 'number';

const PREFIX_PATTERN: Record<LinePrefix, RegExp> = {
  heading: /^#{1,6} /,
  bullet: /^[-*+] /,
  number: /^\d+\. /,
};

/** Any prefix the toolbar adds, so switching kinds replaces the old one instead of stacking. */
const ANY_PREFIX = /^(?:#{1,6} |[-*+] |\d+\. )/;

/**
 * Toggles a line prefix on every line the selection touches: `## ` for a heading, `- ` for a
 * bulleted list, `1. `, `2. `... for a numbered list. If every touched line (ignoring blank
 * ones) already has that kind, it's removed (any heading level counts as a heading, since posts
 * render `#` and `##` the same); otherwise each line gets it, replacing any other
 * kind (a bulleted list becomes numbered). With a caret on an empty line, it inserts the prefix
 * and a placeholder ("Heading", "List item") and selects the placeholder.
 *
 * The selection afterwards covers the same text: a caret stays on its line, and a selection
 * covers the whole of the changed lines.
 */
export function toggleLinePrefix(state: EditState, kind: LinePrefix): EditState {
  const { value, selectionStart: start, selectionEnd: end } = state;
  const blockStart = value.lastIndexOf('\n', start - 1) + 1;
  // A selection ending at the very start of a line doesn't touch that line.
  const lastChar = end > start && value[end - 1] === '\n' ? end - 1 : end;
  const nextBreak = value.indexOf('\n', lastChar);
  const blockEnd = nextBreak === -1 ? value.length : nextBreak;
  const lines = value.slice(blockStart, blockEnd).split('\n');

  // A caret on an empty line: start a new item with a placeholder.
  if (start === end && lines.length === 1 && lines[0] === '') {
    const prefix = kind === 'heading' ? '## ' : kind === 'bullet' ? '- ' : '1. ';
    const placeholder = kind === 'heading' ? PLACEHOLDER.heading : PLACEHOLDER.listItem;
    const at = blockStart + prefix.length;
    return {
      value: value.slice(0, blockStart) + prefix + placeholder + value.slice(blockEnd),
      selectionStart: at,
      selectionEnd: at + placeholder.length,
    };
  }

  const filled = lines.filter((line) => line.trim() !== '');
  const remove = filled.length > 0 && filled.every((line) => PREFIX_PATTERN[kind].test(line));
  let number = 0;
  const changed = lines.map((line) => {
    if (line.trim() === '') return line;
    const bare = line.replace(ANY_PREFIX, '');
    if (remove) return bare;
    number += 1;
    const prefix = kind === 'heading' ? '## ' : kind === 'bullet' ? '- ' : `${number}. `;
    return prefix + bare;
  });
  const block = changed.join('\n');
  const newValue = value.slice(0, blockStart) + block + value.slice(blockEnd);

  if (start === end) {
    // Keep the caret on the same character of its line, moved by the prefix change.
    const delta = changed[0]!.length - lines[0]!.length;
    const caret = Math.max(blockStart, start + delta);
    return { value: newValue, selectionStart: caret, selectionEnd: caret };
  }
  return { value: newValue, selectionStart: blockStart, selectionEnd: blockStart + block.length };
}

/** Whether text looks like a web address, so a selected URL becomes the link's target. */
function looksLikeUrl(text: string): boolean {
  return /^(?:https?:\/\/|mailto:)\S+$/i.test(text);
}

/**
 * Makes a link of the selection: `[text](https://)` with `https://` selected, ready to type or
 * paste the address. A selected address becomes the target instead, with "link text" selected.
 * With nothing selected, it inserts `[link text](https://)` and selects "link text".
 */
export function insertLink(state: EditState): EditState {
  const { value, selectionStart: start, selectionEnd: end } = state;
  const selected = value.slice(start, end).trim();
  const before = value.slice(0, start);
  const after = value.slice(end);

  if (selected !== '' && !looksLikeUrl(selected)) {
    const link = `[${selected}](${PLACEHOLDER.url})`;
    const urlStart = before.length + selected.length + 3;
    return {
      value: before + link + after,
      selectionStart: urlStart,
      selectionEnd: urlStart + PLACEHOLDER.url.length,
    };
  }
  const url = selected || PLACEHOLDER.url;
  const link = `[${PLACEHOLDER.linkText}](${url})`;
  return {
    value: before + link + after,
    selectionStart: before.length + 1,
    selectionEnd: before.length + 1 + PLACEHOLDER.linkText.length,
  };
}
