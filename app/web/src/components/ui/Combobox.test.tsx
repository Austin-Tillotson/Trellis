import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Combobox } from './Combobox';
import { matchSuggestions } from './suggestions';

const TEAMS = ['Design', 'Engineering', 'Finance', 'Product'];

type HarnessProps = {
  initial?: string | null;
  onChange?: (value: string | null) => void;
  onInputChange?: (text: string) => void;
  loading?: boolean;
  error?: string;
  listError?: string;
  disabled?: boolean;
};

/** A Combobox holding its value, filtering TEAMS by the text typed (all of them for none). */
function Harness({ initial = null, onChange, onInputChange, ...rest }: HarnessProps) {
  const [value, setValue] = useState<string | null>(initial);
  const [text, setText] = useState('');
  return (
    <Combobox
      label="Team"
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange?.(next);
      }}
      onInputChange={(next) => {
        setText(next);
        onInputChange?.(next);
      }}
      options={text ? matchSuggestions(TEAMS, text) : TEAMS}
      getOptionKey={(team) => team}
      getOptionLabel={(team) => team}
      emptyText="No matching teams"
      hint="Who they work with"
      {...rest}
    />
  );
}

const input = () => screen.getByRole('combobox', { name: 'Team' });
const listbox = () => screen.queryByRole('listbox', { name: 'Team' });
const optionNames = () =>
  within(listbox()!)
    .queryAllByRole('option')
    .map((option) => option.textContent);
/** The highlighted option's text, from the input's aria-activedescendant. */
const highlighted = () => {
  const id = input().getAttribute('aria-activedescendant');
  return id ? document.getElementById(id)?.textContent : undefined;
};
/** Presses a key in the input; true if the page's own handling of it was prevented. */
const press = (key: string, init: KeyboardEventInit = {}) =>
  !fireEvent.keyDown(input(), { key, ...init });
const liveRegion = () => screen.getByRole('status');

describe('Combobox', () => {
  it('is a labelled ARIA combobox, closed until asked, even when focused', () => {
    render(<Harness />);
    const box = input();
    expect(box).toHaveAttribute('aria-autocomplete', 'list');
    expect(box).toHaveAttribute('aria-expanded', 'false');
    expect(box).toHaveAccessibleDescription('Who they work with');
    box.focus();
    expect(listbox()).not.toBeInTheDocument();
    expect(liveRegion()).toBeEmptyDOMElement();
  });

  it('opens on typing, filtered, and says how many match', () => {
    const onInputChange = vi.fn();
    render(<Harness onInputChange={onInputChange} />);
    fireEvent.change(input(), { target: { value: 'in' } });
    expect(input()).toHaveAttribute('aria-expanded', 'true');
    expect(input()).toHaveAttribute('aria-controls', listbox()!.id);
    expect(optionNames()).toEqual(['Engineering', 'Finance']);
    expect(onInputChange).toHaveBeenLastCalledWith('in');
    expect(liveRegion()).toHaveTextContent('2 results');
    expect(highlighted()).toBeUndefined();
  });

  it('opens on a click, listing everything for empty text', () => {
    render(<Harness />);
    fireEvent.click(input());
    expect(optionNames()).toEqual(TEAMS);
    expect(liveRegion()).toHaveTextContent('4 results');
  });

  it('↓ opens the list on its first option, then moves down, wrapping', () => {
    render(<Harness />);
    expect(press('ArrowDown')).toBe(true);
    expect(listbox()).toBeInTheDocument();
    expect(highlighted()).toBe('Design');
    press('ArrowDown');
    expect(highlighted()).toBe('Engineering');
    press('ArrowDown');
    press('ArrowDown');
    expect(highlighted()).toBe('Product');
    press('ArrowDown');
    expect(highlighted()).toBe('Design');
    const option = screen.getByRole('option', { name: 'Design' });
    expect(option).toHaveAttribute('aria-selected', 'true');
  });

  it('Alt+↓ opens the list without highlighting anything', () => {
    render(<Harness />);
    press('ArrowDown', { altKey: true });
    expect(listbox()).toBeInTheDocument();
    expect(highlighted()).toBeUndefined();
  });

  it('↑ moves up, wrapping to the last option, and does nothing while closed', () => {
    render(<Harness />);
    expect(press('ArrowUp')).toBe(false);
    expect(listbox()).not.toBeInTheDocument();
    press('ArrowDown', { altKey: true });
    expect(press('ArrowUp')).toBe(true);
    expect(highlighted()).toBe('Product');
    press('ArrowUp');
    expect(highlighted()).toBe('Finance');
  });

  it('Enter picks the highlighted option: the input shows it, the list closes', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    fireEvent.change(input(), { target: { value: 'fin' } });
    press('ArrowDown');
    expect(press('Enter')).toBe(true);
    expect(onChange).toHaveBeenCalledExactlyOnceWith('Finance');
    expect(input()).toHaveValue('Finance');
    expect(listbox()).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Clear team' })).toBeInTheDocument();
  });

  it('Enter with nothing highlighted picks nothing and never submits the form', () => {
    const onChange = vi.fn();
    const onSubmit = vi.fn((event: { preventDefault: () => void }) => event.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <Harness onChange={onChange} />
      </form>,
    );
    fireEvent.change(input(), { target: { value: 'de' } });
    expect(press('Enter')).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('picks an option clicked in the list, keeping focus in the input', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    input().focus();
    fireEvent.click(input());
    const option = screen.getByRole('option', { name: 'Product' });
    // The mousedown is prevented, so the input doesn't blur first.
    expect(fireEvent.mouseDown(option)).toBe(false);
    fireEvent.click(option);
    expect(onChange).toHaveBeenCalledExactlyOnceWith('Product');
    expect(input()).toHaveValue('Product');
  });

  it('typing only searches: the value stays until a pick', () => {
    const onChange = vi.fn();
    render(<Harness initial="Design" onChange={onChange} />);
    expect(input()).toHaveValue('Design');
    fireEvent.change(input(), { target: { value: 'Desi' } });
    fireEvent.change(input(), { target: { value: '' } });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Clear team' })).toBeInTheDocument();
  });

  it('the first Escape closes the list; the second clears the typed text, back to the first page', () => {
    const onInputChange = vi.fn();
    render(<Harness onInputChange={onInputChange} />);
    fireEvent.change(input(), { target: { value: 'eng' } });
    expect(press('Escape')).toBe(true);
    expect(listbox()).not.toBeInTheDocument();
    expect(input()).toHaveValue('eng');
    expect(press('Escape')).toBe(true);
    // Nothing is chosen, so the input is empty, and the search resets.
    expect(input()).toHaveValue('');
    expect(onInputChange).toHaveBeenLastCalledWith('');
    // Nothing left for Escape to do: it's left to whatever is around the field (e.g. a dialog).
    expect(press('Escape')).toBe(false);
  });

  it('two Escapes leave the chosen value unchanged and put its label back at once', () => {
    const onChange = vi.fn();
    const onInputChange = vi.fn();
    render(<Harness initial="Design" onChange={onChange} onInputChange={onInputChange} />);
    fireEvent.change(input(), { target: { value: 'fin' } });
    expect(press('Escape')).toBe(true);
    expect(input()).toHaveValue('fin');
    expect(press('Escape')).toBe(true);
    expect(input()).toHaveValue('Design');
    expect(onChange).not.toHaveBeenCalled();
    expect(onInputChange).toHaveBeenLastCalledWith('');
    expect(screen.getByRole('button', { name: 'Clear team' })).toBeInTheDocument();
    // Nothing typed any more: Escape is left to whatever is around the field.
    expect(press('Escape')).toBe(false);
    expect(input()).toHaveValue('Design');
  });

  it('the second Escape also puts the label back after the text was deleted', () => {
    render(<Harness initial="Design" />);
    fireEvent.change(input(), { target: { value: '' } });
    press('Escape');
    expect(press('Escape')).toBe(true);
    expect(input()).toHaveValue('Design');
  });

  it('Tab closes the list without picking, and the label comes back', () => {
    const onChange = vi.fn();
    render(<Harness initial="Design" onChange={onChange} />);
    fireEvent.change(input(), { target: { value: 'fin' } });
    press('ArrowDown');
    expect(highlighted()).toBe('Finance');
    expect(press('Tab')).toBe(false);
    fireEvent.blur(input());
    expect(listbox()).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
    expect(input()).toHaveValue('Design');
  });

  it('leaving without a pick empties the text when nothing is chosen', () => {
    const onInputChange = vi.fn();
    render(<Harness onInputChange={onInputChange} />);
    fireEvent.change(input(), { target: { value: 'pro' } });
    fireEvent.blur(input());
    expect(input()).toHaveValue('');
    // The search goes back to the first page too.
    expect(onInputChange).toHaveBeenLastCalledWith('');
  });

  it('leaves Home and End to the input, to move the caret', () => {
    render(<Harness />);
    fireEvent.change(input(), { target: { value: 'eng' } });
    expect(press('Home')).toBe(false);
    expect(press('End')).toBe(false);
    expect(listbox()).toBeInTheDocument();
  });

  it('the clear button clears the value and puts focus back in the input', () => {
    const onChange = vi.fn();
    render(<Harness initial="Design" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Clear team' }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith(null);
    expect(input()).toHaveValue('');
    expect(input()).toHaveFocus();
    expect(screen.queryByRole('button', { name: 'Clear team' })).not.toBeInTheDocument();
  });

  it('says when nothing matches, or that the options are loading', () => {
    const { rerender } = render(<Harness />);
    fireEvent.change(input(), { target: { value: 'zzz' } });
    expect(within(input().parentElement!).getByText('No matching teams')).toBeInTheDocument();
    expect(liveRegion()).toHaveTextContent('No results');
    expect(optionNames()).toEqual([]);

    rerender(<Harness loading />);
    expect(within(input().parentElement!).getByText('Loading…')).toBeInTheDocument();
    expect(liveRegion()).toHaveTextContent('Loading…');
  });

  it('shows a failed load in the list instead of options', () => {
    render(<Harness listError="Couldn't load the list." />);
    fireEvent.click(input());
    expect(within(input().parentElement!).getByText("Couldn't load the list.")).toBeInTheDocument();
    expect(optionNames()).toEqual([]);
    expect(press('ArrowDown')).toBe(true);
    expect(highlighted()).toBeUndefined();
  });

  it('shows a problem with the value under the field, marked invalid', () => {
    render(<Harness error="Choose a team" />);
    expect(input()).toHaveAttribute('aria-invalid', 'true');
    expect(input()).toHaveAccessibleDescription('Who they work with Choose a team');
  });

  it('when disabled, shows its value without a clear button', () => {
    render(<Harness initial="Sales" disabled />);
    expect(input()).toBeDisabled();
    expect(input()).toHaveValue('Sales');
    expect(screen.queryByRole('button', { name: 'Clear team' })).not.toBeInTheDocument();
  });
});
