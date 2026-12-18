// The editor's wiring: the toolbar and shortcuts apply markdownEditing.ts's changes (tested there
// in full) and put the selection back, Preview shows the text rendered, and the counter, hint
// and error are linked to the text area.
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { MarkdownEditor } from './MarkdownEditor';

function Example({ initial = '', error }: { initial?: string; error?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <MemoryRouter>
      <MarkdownEditor
        label="Post"
        value={value}
        onChange={setValue}
        maxLength={20}
        hint="Markdown works."
        error={error}
      />
    </MemoryRouter>
  );
}

function textarea(): HTMLTextAreaElement {
  return screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Post' });
}

function select(start: number, end: number) {
  textarea().focus();
  textarea().setSelectionRange(start, end);
}

describe('MarkdownEditor', () => {
  it('is a text area named by its label, described by its hint and counter', () => {
    render(<Example initial="Hello" />);
    expect(textarea()).toHaveValue('Hello');
    expect(textarea()).toHaveAccessibleDescription('Markdown works. 5 / 20');
  });

  it('has a formatting toolbar with labelled buttons and their shortcuts', () => {
    render(<Example />);
    const toolbar = screen.getByRole('toolbar', { name: 'Formatting' });
    expect(toolbar).toBeInTheDocument();
    for (const name of [
      /^Bold \((Ctrl\+|⌘)B\)$/,
      /^Italic \((Ctrl\+|⌘)I\)$/,
      /^Heading$/,
      /^Bulleted list$/,
      /^Numbered list$/,
      /^Link \((Ctrl\+|⌘)K\)$/,
    ]) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
    expect(screen.getByRole('button', { name: /^Bold/ })).toHaveAttribute(
      'aria-keyshortcuts',
      'Control+B Meta+B',
    );
  });

  it('is one Tab stop, with the arrow keys, Home and End moving between its buttons', () => {
    render(<Example initial="hi" />);
    const toolbar = screen.getByRole('toolbar', { name: 'Formatting' });
    const buttons = within(toolbar).getAllByRole('button');
    const tabStops = () => buttons.filter((button) => button.tabIndex === 0);
    expect(buttons).toHaveLength(6);
    expect(tabStops()).toEqual([buttons[0]]);

    buttons[0]!.focus();
    fireEvent.keyDown(buttons[0]!, { key: 'ArrowRight' });
    expect(buttons[1]).toHaveFocus();
    expect(tabStops()).toEqual([buttons[1]]);
    fireEvent.keyDown(buttons[1]!, { key: 'End' });
    expect(buttons[5]).toHaveFocus();
    fireEvent.keyDown(buttons[5]!, { key: 'ArrowRight' });
    expect(buttons[0]).toHaveFocus(); // Wraps to the first.
    fireEvent.keyDown(buttons[0]!, { key: 'ArrowLeft' });
    expect(buttons[5]).toHaveFocus(); // And back to the last.
    fireEvent.keyDown(buttons[5]!, { key: 'Home' });
    expect(buttons[0]).toHaveFocus();
    expect(tabStops()).toEqual([buttons[0]]);
  });

  it('remembers the last button focused as its Tab stop, and ignores other keys', () => {
    render(<Example initial="hi" />);
    const buttons = within(screen.getByRole('toolbar')).getAllByRole('button');
    act(() => buttons[3]!.focus()); // As a click or a screen reader's cursor would.
    expect(buttons.filter((button) => button.tabIndex === 0)).toEqual([buttons[3]]);
    const down = fireEvent.keyDown(buttons[3]!, { key: 'ArrowDown' });
    expect(down).toBe(true); // Not prevented.
    expect(buttons[3]).toHaveFocus();
  });

  it('applies a button chosen with the keyboard to the text area selection', () => {
    render(<Example initial="say hi" />);
    select(4, 6);
    const buttons = within(screen.getByRole('toolbar')).getAllByRole('button');
    buttons[0]!.focus();
    fireEvent.keyDown(buttons[0]!, { key: 'ArrowRight' });
    fireEvent.click(buttons[1]!); // Enter or Space on a button clicks it.
    expect(textarea()).toHaveValue('say _hi_');
    expect(textarea()).toHaveFocus();
  });

  it('bolds the selection from the toolbar and keeps it selected', () => {
    render(<Example initial="say hi" />);
    select(4, 6);
    fireEvent.click(screen.getByRole('button', { name: /^Bold/ }));
    expect(textarea()).toHaveValue('say **hi**');
    expect([textarea().selectionStart, textarea().selectionEnd]).toEqual([6, 8]);
    expect(textarea()).toHaveFocus();
  });

  it('applies the list, heading and link buttons to the text', () => {
    render(<Example initial="one" />);
    select(0, 3);
    fireEvent.click(screen.getByRole('button', { name: 'Bulleted list' }));
    expect(textarea()).toHaveValue('- one');
    fireEvent.click(screen.getByRole('button', { name: 'Numbered list' }));
    expect(textarea()).toHaveValue('1. one');
    fireEvent.click(screen.getByRole('button', { name: 'Heading' }));
    expect(textarea()).toHaveValue('## one');
  });

  it('applies Ctrl or ⌘ shortcuts for bold, italic and link', () => {
    render(<Example initial="hi" />);
    select(0, 2);
    fireEvent.keyDown(textarea(), { key: 'b', ctrlKey: true });
    expect(textarea()).toHaveValue('**hi**');
    select(2, 4);
    fireEvent.keyDown(textarea(), { key: 'i', metaKey: true });
    expect(textarea()).toHaveValue('**_hi_**');
    select(0, 0);
    fireEvent.keyDown(textarea(), { key: 'K', ctrlKey: true });
    expect(textarea().value.startsWith('[link text](https://)')).toBe(true);
  });

  it('leaves other key combinations alone', () => {
    render(<Example initial="hi" />);
    select(0, 2);
    const event = fireEvent.keyDown(textarea(), { key: 'b', ctrlKey: true, shiftKey: true });
    expect(event).toBe(true); // Not prevented.
    fireEvent.keyDown(textarea(), { key: 'b' });
    expect(textarea()).toHaveValue('hi');
  });

  it('keeps the selection when a toolbar button is pressed', () => {
    render(<Example initial="hi" />);
    const mouseDown = fireEvent.mouseDown(screen.getByRole('button', { name: /^Bold/ }));
    expect(mouseDown).toBe(false); // Default prevented, so focus stays in the text area.
  });

  it('previews the text rendered, with the toolbar off, and goes back to writing', () => {
    render(<Example initial={'# Title\n\nSome **bold** text'} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Preview' }));
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Title' })).toBeInTheDocument();
    expect(screen.getByText('bold').tagName).toBe('STRONG');
    expect(screen.getByRole('button', { name: /^Bold/ })).toBeDisabled();

    fireEvent.click(screen.getByRole('radio', { name: 'Write' }));
    expect(textarea()).toHaveValue('# Title\n\nSome **bold** text');
    expect(screen.getByRole('button', { name: /^Bold/ })).toBeEnabled();
  });

  it('says so when there is nothing to preview', () => {
    render(<Example />);
    fireEvent.click(screen.getByRole('radio', { name: 'Preview' }));
    expect(screen.getByText('Nothing to preview yet.')).toBeInTheDocument();
  });

  it('counts characters as the API does, and marks going over without cutting the text', () => {
    render(<Example initial={'😀'.repeat(5)} />);
    expect(screen.getByText('5 / 20')).toBeInTheDocument();
    fireEvent.change(textarea(), { target: { value: 'x'.repeat(25) } });
    expect(textarea()).toHaveValue('x'.repeat(25));
    expect(screen.getByText('25 / 20').className).toMatch(/counter--over/);
  });

  it('shows an error, marks the field invalid and links the message', () => {
    render(<Example error="Write something." />);
    expect(textarea()).toHaveAttribute('aria-invalid', 'true');
    expect(textarea()).toHaveAccessibleDescription(/Write something\./);
  });

  it('passes its id and ref to the text area', () => {
    const ref = vi.fn();
    render(<MarkdownEditor label="Body" value="" onChange={() => undefined} id="body" ref={ref} />);
    expect(screen.getByRole('textbox', { name: 'Body' })).toHaveAttribute('id', 'body');
    expect(ref).toHaveBeenCalledWith(expect.any(HTMLTextAreaElement));
  });
});
