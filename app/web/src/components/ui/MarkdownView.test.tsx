// MarkdownView renders posts safely: what Markdown can do, what it must never do (raw HTML,
// images, unsafe links), and the heading and link rules that fit posts into the page.
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { MarkdownView } from './MarkdownView';
import { safeMarkdownUrl } from './safeMarkdownUrl';

function show(markdown: string) {
  return render(
    <MemoryRouter>
      <MarkdownView markdown={markdown} />
    </MemoryRouter>,
  );
}

describe('safeMarkdownUrl', () => {
  it.each([
    ['https://example.com/a?b=1#c', 'https://example.com/a?b=1#c'],
    ['http://example.com', 'http://example.com'],
    ['HTTPS://EXAMPLE.COM', 'HTTPS://EXAMPLE.COM'],
    ['mailto:people@example.com', 'mailto:people@example.com'],
    ['MailTo:people@example.com', 'MailTo:people@example.com'],
    ['  https://example.com  ', 'https://example.com'],
    ['/time-off', '/time-off'],
    ['/announcements?filter=unread#top', '/announcements?filter=unread#top'],
    ['/', '/'],
    ['#contacts', '#contacts'],
  ])('keeps %s', (url, expected) => {
    expect(safeMarkdownUrl(url)).toBe(expected);
  });

  it.each([
    ['javascript:', 'javascript:alert(1)'],
    ['javascript: in capitals, padded', '  JavaScript:alert(1)'],
    ['javascript: split by a tab', 'java\tscript:alert(1)'],
    ['data:', 'data:text/html,<script>alert(1)</script>'],
    ['vbscript:', 'vbscript:msgbox(1)'],
    ['irc:', 'irc://irc.example.net/chan'],
    ['xmpp:', 'xmpp:someone@example.com'],
    ['file:', 'file:///etc/passwd'],
    ['a protocol-relative URL', '//evil.example'],
    ['a backslash after the slash', '/\\evil.example'],
    ['an encoded backslash after the slash', '/%5Cevil.example'],
    ['an encoded slash after the slash', '/%2fevil.example'],
    ['a protocol-relative URL hidden by a tab', '/\t/evil.example'],
    ['a protocol-relative URL hidden by a newline', '/\n/evil.example'],
    ['a bare relative path', 'foo/bar'],
    ['a dot path', './time-off'],
    ['a parent path', '../secret'],
    ['an empty URL', ''],
    ['only spaces', '   '],
  ])('drops %s', (_name, url) => {
    expect(safeMarkdownUrl(url)).toBeNull();
  });
});

describe('MarkdownView', () => {
  it('starts headings at h2: # and ## are h2, ### is h3, #### and below are h4', () => {
    show('# One\n\n## Two\n\n### Three\n\n#### Four\n\n##### Five\n\n###### Six');
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'One',
      'Two',
    ]);
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('Three');
    expect(screen.getAllByRole('heading', { level: 4 }).map((h) => h.textContent)).toEqual([
      'Four',
      'Five',
      'Six',
    ]);
  });

  it('renders emphasis, strikethrough, code and quotes', () => {
    const { container } = show('**bold**, _italic_, ~~gone~~ and `code`\n\n> quoted');
    expect(container.querySelector('strong')).toHaveTextContent('bold');
    expect(container.querySelector('em')).toHaveTextContent('italic');
    expect(container.querySelector('del')).toHaveTextContent('gone');
    expect(container.querySelector('code')).toHaveTextContent('code');
    expect(container.querySelector('blockquote')).toHaveTextContent('quoted');
  });

  it('renders bulleted, numbered and task lists', () => {
    show('- one\n- two\n\n1. first\n2. second\n\n- [x] done\n- [ ] to do');
    const lists = screen.getAllByRole('list');
    expect(lists.map((list) => list.tagName)).toEqual(['UL', 'OL', 'UL']);
    expect(within(lists[1]!).getAllByRole('listitem')).toHaveLength(2);
    const boxes = screen.getAllByRole('checkbox');
    expect(boxes.map((box) => (box as HTMLInputElement).checked)).toEqual([true, false]);
  });

  it('renders a GFM table inside a sideways scroll wrapper', () => {
    show('| Team | Who |\n| --- | --- |\n| IT | Ravi |');
    const table = screen.getByRole('table');
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((th) => th.textContent),
    ).toEqual(['Team', 'Who']);
    expect(within(table).getByRole('cell', { name: 'Ravi' })).toBeInTheDocument();
    expect(table.parentElement?.className).toMatch(/markdown__table-scroll/);
  });

  it('keeps in-app paths in the app, as router links', () => {
    show('[Time off](/time-off)');
    const link = screen.getByRole('link', { name: 'Time off' });
    expect(link).toHaveAttribute('href', '/time-off');
    expect(link).not.toHaveAttribute('target');
  });

  it('opens web links in a new tab, safely, and says so', () => {
    show('[Status](https://example.com/status) and https://example.org');
    // jsdom's name calculation trims the space before the hidden text; browsers keep it.
    const link = screen.getByRole('link', { name: /^Status ?\(opens in a new tab\)$/ });
    expect(link).toHaveAttribute('href', 'https://example.com/status');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    // A bare address is linked too (GFM autolink).
    expect(
      screen.getByRole('link', { name: /^https:\/\/example\.org ?\(opens in a new tab\)$/ }),
    ).toHaveAttribute('href', 'https://example.org');
  });

  it('keeps mailto and #fragment links as ordinary links in the same tab', () => {
    show('[Email us](mailto:people@example.com) or see [contacts](#contacts)');
    for (const [name, href] of [
      ['Email us', 'mailto:people@example.com'],
      ['contacts', '#contacts'],
    ] as const) {
      const link = screen.getByRole('link', { name });
      expect(link).toHaveAttribute('href', href);
      expect(link).not.toHaveAttribute('target');
    }
  });

  it.each([
    ['javascript:', 'javascript:alert(1)'],
    ['data:', 'data:text/html,hi'],
    ['irc:', 'irc://irc.example.net'],
    ['a protocol-relative URL', '//evil.example'],
    ['a backslash path', '/\\evil.example'],
    ['a bare relative path', 'foo/bar'],
  ])('shows a %s link as plain text, with no <a>', (_name, url) => {
    const { container } = show(`Click [here](${url}) now`);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(container.querySelector('a')).toBeNull();
    expect(container).toHaveTextContent('Click here now');
  });

  it('never renders raw HTML: no script, no img, no inline handlers', () => {
    const { container } = show(
      'Before <script>alert("x")</script> <img src="x" onerror="alert(1)"> <b onclick="x()">b</b>\n\n<div>block</div>\n\nAfter',
    );
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('[onerror], [onclick]')).toBeNull();
    // Inside the view's own wrapper, no <div> from the post.
    expect(container.firstElementChild?.querySelector('div')).toBeNull();
    expect(container.innerHTML).not.toMatch(/<script|<img|onerror|onclick/i);
    expect(container).toHaveTextContent('Before');
    expect(container).toHaveTextContent('After');
  });

  it('drops Markdown images, keeping nothing of them', () => {
    const { container } = show('See ![a cat](https://example.com/cat.png) here');
    expect(container.querySelector('img')).toBeNull();
    expect(container).toHaveTextContent('See here');
  });

  it('drops an image inside a link, keeping the link', () => {
    const { container } = show('[![logo](https://example.com/l.png) Home](/)');
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
  });

  it('takes a className for its container', () => {
    const { container } = render(
      <MemoryRouter>
        <MarkdownView markdown="Hi" className="extra" />
      </MemoryRouter>,
    );
    expect(container.firstElementChild).toHaveClass('extra');
  });
});
