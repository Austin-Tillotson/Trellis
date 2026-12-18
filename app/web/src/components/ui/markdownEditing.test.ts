import { describe, expect, it } from 'vitest';
import {
  insertLink,
  PLACEHOLDER,
  toggleLinePrefix,
  wrapSelection,
  type EditState,
} from './markdownEditing';

/**
 * Writes a state as text: `{...}` around the selection, or `|` at a caret. Tests read as
 * "hello {world}" → "hello **{world}**".
 */
function show({ value, selectionStart, selectionEnd }: EditState): string {
  if (selectionStart === selectionEnd) {
    return `${value.slice(0, selectionStart)}|${value.slice(selectionStart)}`;
  }
  return `${value.slice(0, selectionStart)}{${value.slice(selectionStart, selectionEnd)}}${value.slice(selectionEnd)}`;
}

/** Reads a state written as {@link show} writes it. */
function state(text: string): EditState {
  const caret = text.indexOf('|');
  if (caret !== -1) {
    return { value: text.replace('|', ''), selectionStart: caret, selectionEnd: caret };
  }
  const open = text.indexOf('{');
  const close = text.indexOf('}');
  return {
    value: text.replace('{', '').replace('}', ''),
    selectionStart: open,
    selectionEnd: close - 1,
  };
}

const bold = (text: string) => show(wrapSelection(state(text), '**', PLACEHOLDER.bold));
const italic = (text: string) => show(wrapSelection(state(text), '_', PLACEHOLDER.italic));

describe('wrapSelection', () => {
  it.each([
    ['wraps a selection, keeping it selected', 'say {hello} now', 'say **{hello}** now'],
    ['inserts a selected placeholder at a caret', 'say | now', 'say **{bold text}** now'],
    ['keeps edge spaces outside the markers', 'say{ hello }now', 'say **{hello}** now'],
    ['unwraps when the markers are just outside', 'say **{hello}** now', 'say {hello} now'],
    ['unwraps when the markers are selected too', 'say {**hello**} now', 'say {hello} now'],
    ['wraps a selection over several lines', '{one\ntwo}', '**{one\ntwo}**'],
    ['inserts a placeholder for a selection of spaces', 'a{  }b', 'a  **{bold text}**b'],
  ])('bold: %s', (_name, before, after) => {
    expect(bold(before)).toBe(after);
  });

  it.each([
    ['wraps in underscores', 'say {hello}', 'say _{hello}_'],
    ['inserts a placeholder at a caret', '|', '_{italic text}_'],
    ['unwraps', 'say _{hello}_', 'say {hello}'],
  ])('italic: %s', (_name, before, after) => {
    expect(italic(before)).toBe(after);
  });

  it("doesn't take the asterisks of bold for italic ones", () => {
    const result = wrapSelection(state('**{x}**'), '*', 'italic text');
    expect(show(result)).toBe('***{x}***');
  });
});

const heading = (text: string) => show(toggleLinePrefix(state(text), 'heading'));
const bullet = (text: string) => show(toggleLinePrefix(state(text), 'bullet'));
const number = (text: string) => show(toggleLinePrefix(state(text), 'number'));

describe('toggleLinePrefix', () => {
  it.each([
    ['adds a heading to the caret line, keeping the caret', 'Intro\nTi|tle', 'Intro\n## Ti|tle'],
    ['removes a heading', '## Ti|tle', 'Ti|tle'],
    ['removes any heading level', '# Ti|tle', 'Ti|tle'],
    ['turns a list item into a heading', '- Ti|tle', '## Ti|tle'],
    ['inserts a placeholder on an empty line', 'a\n|\nb', 'a\n## {Heading}\nb'],
    ['works on the first line', '|Title', '## |Title'],
  ])('heading: %s', (_name, before, after) => {
    expect(heading(before)).toBe(after);
  });

  it.each([
    ['bullets every selected line', '{one\ntwo}', '{- one\n- two}'],
    ['bullets every line the selection touches', 'o{ne\ntw}o', '{- one\n- two}'],
    ['removes bullets when every line has one', '{- one\n- two}', '{one\ntwo}'],
    ['adds them when only some lines have one', '{- one\ntwo}', '{- one\n- two}'],
    ['leaves blank lines alone', '{one\n\ntwo}', '{- one\n\n- two}'],
    ['ignores a line the selection ends at the start of', '{one\n}two', '{- one}\ntwo'],
    ['inserts a placeholder on an empty line', '|', '- {List item}'],
    ['removes a bullet at a caret', '- it|em', 'it|em'],
    ['moves a caret inside the old prefix to the line start', '-| item', '|item'],
  ])('bullet: %s', (_name, before, after) => {
    expect(bullet(before)).toBe(after);
  });

  it.each([
    ['numbers every selected line in order', '{one\ntwo\nthree}', '{1. one\n2. two\n3. three}'],
    ['turns a bulleted list into a numbered one', '{- one\n- two}', '{1. one\n2. two}'],
    ['removes numbers when every line has one', '{1. one\n2. two}', '{one\ntwo}'],
    ['numbers past blank lines', '{a\n\nb}', '{1. a\n\n2. b}'],
    ['inserts a placeholder on an empty line', 'x\n|', 'x\n1. {List item}'],
  ])('number: %s', (_name, before, after) => {
    expect(number(before)).toBe(after);
  });

  it('turns a numbered list into a bulleted one', () => {
    expect(bullet('{1. one\n2. two}')).toBe('{- one\n- two}');
  });
});

const link = (text: string) => show(insertLink(state(text)));

describe('insertLink', () => {
  it.each([
    ['links the selection and selects the address', 'see {the docs}', 'see [the docs]({https://})'],
    ['inserts a placeholder link at a caret', 'see |', 'see [{link text}](https://)'],
    [
      'uses a selected address as the target',
      'see {https://example.com}',
      'see [{link text}](https://example.com)',
    ],
    ['takes a mailto address as the target', '{mailto:a@b.co}', '[{link text}](mailto:a@b.co)'],
    ['trims the selected text', '{ docs }', '[docs]({https://})'],
  ])('%s', (_name, before, after) => {
    expect(link(before)).toBe(after);
  });
});
