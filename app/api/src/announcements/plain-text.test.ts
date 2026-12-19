import { describe, expect, it } from 'vitest';
import { seedAnnouncements } from '../db/seed/data/announcements';
import { EXCERPT_LENGTH, excerpt, markdownToPlainText } from './plain-text';

describe('markdownToPlainText', () => {
  it.each([
    ['headings', '# Title\n## Sub\n###### Six', 'Title Sub Six'],
    ['a hash that is not a heading', '#hashtag and C# code', '#hashtag and C# code'],
    [
      'bold, italic and strikethrough',
      '**bold** __bold__ *it* _it_ ~~gone~~',
      'bold bold it it gone',
    ],
    ['emphasis inside a sentence', 'a **very** big _deal_.', 'a very big deal.'],
    [
      'underscores and stars inside words',
      'snake_case_name and 2*3*4',
      'snake_case_name and 2*3*4',
    ],
    [
      'links, keeping their text',
      'See [Time off](/time-off) or [mail](mailto:a@b.dev).',
      'See Time off or mail.',
    ],
    [
      'reference links and definitions',
      'Read [the guide][g].\n\n[g]: https://example.com',
      'Read the guide.',
    ],
    ['autolinks, keeping the address', 'Go to <https://trellis.dev>', 'Go to https://trellis.dev'],
    ['images, dropped', 'Before ![a chart](https://x.test/c.png) after', 'Before after'],
    ['bulleted lists', '- one\n* two\n+ three', 'one two three'],
    ['numbered lists', '1. one\n2) two\n10. ten', 'one two ten'],
    ['task lists', '- [ ] todo\n- [x] done', 'todo done'],
    ['nested list items', '- one\n  - inner', 'one inner'],
    ['block quotes, nested too', '> quoted\n> > deeper\n> - listed', 'quoted deeper listed'],
    ['inline code', 'Run `npm test` now', 'Run npm test now'],
    ['code fences', '```ts\nconst a = 1;\n```\n~~~\nplain\n~~~', 'const a = 1; plain'],
    ['thematic breaks', 'above\n\n---\n\n***\n\nbelow', 'above below'],
    ['raw HTML tags', 'Hi <b>there</b><script>alert(1)</script> <br/>you', 'Hi therealert(1) you'],
    ['backslash escapes', 'Not \\*bold\\* and 5 \\| 6', 'Not *bold* and 5 | 6'],
    ['blank lines and spacing', '  one \n\n\n   two\t three  ', 'one two three'],
  ])('removes %s', (_name, markdown, text) => {
    expect(markdownToPlainText(markdown)).toBe(text);
  });

  it('keeps table cells, without pipes or the separator row', () => {
    const table = [
      '| What | Who |',
      '| --- | :---: |',
      '| Payroll | **Finance** |',
      'Time off | People Ops',
    ].join('\n');
    expect(markdownToPlainText(table)).toBe('What Who Payroll Finance Time off People Ops');
  });

  it('gives a body that is only a table its cells', () => {
    expect(excerpt('|a|b|\n|-|-|\n|1|2|')).toBe('a b 1 2');
  });

  it('gives the empty string for syntax with no text', () => {
    expect(markdownToPlainText('---\n\n```\n```\n![x](y)')).toBe('');
  });
});

describe('excerpt', () => {
  it('leaves short text alone', () => {
    expect(excerpt('Just **one** line.')).toBe('Just one line.');
    const exact = 'x'.repeat(EXCERPT_LENGTH);
    expect(excerpt(exact)).toBe(exact);
  });

  it('cuts at a word boundary with an ellipsis, within the limit', () => {
    const words = Array.from({ length: 60 }, (_, i) => `word${i}`).join(' ');
    const cut = excerpt(words);
    expect(cut.endsWith('…')).toBe(true);
    expect(Array.from(cut).length).toBeLessThanOrEqual(EXCERPT_LENGTH);
    // Ends on a whole word: what's before the ellipsis is a prefix of whole words.
    expect(words.startsWith(cut.slice(0, -1))).toBe(true);
    expect(words.charAt(cut.length - 1)).toBe(' ');
  });

  it('keeps the last word when the cut falls just after it', () => {
    // 159 characters of words, then a space: the whole 159 fit before the ellipsis.
    const text = `${'a'.repeat(79)} ${'b'.repeat(79)} more`;
    expect(excerpt(text)).toBe(`${'a'.repeat(79)} ${'b'.repeat(79)}…`);
  });

  it('drops punctuation left dangling at the cut', () => {
    expect(excerpt('One, two, three, four', 12)).toBe('One, two…');
  });

  it('cuts mid-word when the first word is longer than the limit', () => {
    expect(excerpt('x'.repeat(300), 10)).toBe(`${'x'.repeat(9)}…`);
  });

  it('counts characters, not UTF-16 code units', () => {
    const emoji = '😀'.repeat(EXCERPT_LENGTH);
    expect(excerpt(emoji)).toBe(emoji);
    expect(Array.from(excerpt(`${emoji} more`)).length).toBeLessThanOrEqual(EXCERPT_LENGTH);
  });

  it('gives every seed post a non-empty excerpt within the limit', () => {
    for (const post of seedAnnouncements) {
      const text = excerpt(post.body);
      expect(text, post.key).not.toBe('');
      expect(Array.from(text).length, post.key).toBeLessThanOrEqual(EXCERPT_LENGTH);
      expect(text, post.key).not.toMatch(/[|#*`]|\]\(/);
    }
  });
});
