import { fireEvent, render, screen } from '@testing-library/react';
import { createRef, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { SearchField } from './SearchField';
import { matchSuggestions } from './suggestions';
import { Select } from './Select';
import { Tag } from './Tag';
import { TextField } from './TextField';

describe('TextField', () => {
  it('is a text input named by its label', () => {
    render(<TextField label="Pronouns" defaultValue="she/her" />);
    const input = screen.getByRole('textbox', { name: 'Pronouns' });
    expect(input.tagName).toBe('INPUT');
    expect(input).toHaveAttribute('type', 'text');
    expect(input).toHaveValue('she/her');
    expect(input).not.toHaveAttribute('aria-invalid');
    expect(input).not.toHaveAttribute('aria-describedby');
  });

  it('describes the field with its hint and error, and marks it invalid', () => {
    render(
      <TextField
        label="Preferred name"
        hint="Shown instead of your first name"
        error="Preferred name must be at most 40 characters."
      />,
    );
    const input = screen.getByRole('textbox', { name: 'Preferred name' });
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription(
      'Shown instead of your first name Preferred name must be at most 40 characters.',
    );
  });

  it('is a textarea when multiline, with a live character counter', () => {
    function Bio() {
      const [value, setValue] = useState('Hello');
      return (
        <TextField
          label="Bio"
          multiline
          maxLength={500}
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
      );
    }
    render(<Bio />);
    const textarea = screen.getByRole('textbox', { name: 'Bio' });
    expect(textarea.tagName).toBe('TEXTAREA');
    expect(textarea).toHaveAttribute('maxlength', '500');
    expect(textarea).not.toHaveAttribute('multiline');
    expect(textarea).toHaveAccessibleDescription('5 / 500');

    fireEvent.change(textarea, { target: { value: 'Hello there' } });
    expect(screen.getByText('11 / 500')).toBeInTheDocument();
  });

  it('passes other props to the input and calls onChange', () => {
    const onChange = vi.fn();
    render(<TextField label="Phone" type="tel" placeholder="(555) 014-0000" onChange={onChange} />);
    const input = screen.getByRole('textbox', { name: 'Phone' });
    expect(input).toHaveAttribute('type', 'tel');
    fireEvent.change(input, { target: { value: '555' } });
    expect(onChange).toHaveBeenCalledOnce();
  });
});

describe('SearchField', () => {
  function Search({ initial = '' }: { initial?: string }) {
    const [value, setValue] = useState(initial);
    return <SearchField label="Search employees" value={value} onChange={setValue} />;
  }

  it('is a search box named by its hidden label, with no clear button while empty', () => {
    render(<Search />);
    const input = screen.getByRole('searchbox', { name: 'Search employees' });
    expect(input).toHaveAttribute('type', 'search');
    expect(screen.queryByRole('button', { name: 'Clear search' })).not.toBeInTheDocument();
  });

  it('reports typing, and clears with the clear button, keeping focus in the box', () => {
    render(<Search />);
    const input = screen.getByRole('searchbox', { name: 'Search employees' });

    fireEvent.change(input, { target: { value: 'graph' } });
    expect(input).toHaveValue('graph');

    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(input).toHaveValue('');
    expect(input).toHaveFocus();
    expect(screen.queryByRole('button', { name: 'Clear search' })).not.toBeInTheDocument();
  });
});

describe('matchSuggestions', () => {
  const NAMES = ['Nina Alvarez', 'Sam Chen', 'Dani  Okafor', 'Sam Chen', 'Leo Park'];

  it('keeps those containing the text anywhere, ignoring case and spaces, each once, in order', () => {
    expect(matchSuggestions(NAMES, 'ni')).toEqual(['Nina Alvarez', 'Dani  Okafor']);
    expect(matchSuggestions(NAMES, ' SAM   chen ')).toEqual(['Sam Chen']);
    expect(matchSuggestions(NAMES, 'ani o')).toEqual(['Dani  Okafor']);
  });

  it('keeps nothing for empty text or no match', () => {
    expect(matchSuggestions(NAMES, '   ')).toEqual([]);
    expect(matchSuggestions(NAMES, 'xyz')).toEqual([]);
  });
});

describe('TextField suggestions', () => {
  const PLACES = ['Austin', 'Denver', 'Remote'];

  function LocationField({ onSubmit }: { onSubmit?: () => void }) {
    const [value, setValue] = useState('');
    return (
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit?.();
        }}
      >
        <TextField
          label="Location"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          suggestions={PLACES}
          onPick={setValue}
        />
      </form>
    );
  }

  const box = () => screen.getByRole('combobox', { name: 'Location' });

  it('is a plain text box without suggestions', () => {
    render(<TextField label="Location" value="" onChange={() => undefined} />);
    expect(screen.getByRole('textbox', { name: 'Location' })).not.toHaveAttribute('role');
  });

  it('lists matches as you type, linked to the box', () => {
    render(<LocationField />);
    fireEvent.change(box(), { target: { value: 'e' } });
    expect(box()).toHaveAttribute('aria-expanded', 'true');
    expect(box()).toHaveAttribute('aria-autocomplete', 'list');
    const list = screen.getByRole('listbox', { name: 'Suggestions' });
    expect(box()).toHaveAttribute('aria-controls', list.id);
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Denver', 'Remote']);
  });

  it('highlights with ↓ and ↑, wrapping, and picks with Enter without submitting', () => {
    const onSubmit = vi.fn();
    render(<LocationField onSubmit={onSubmit} />);
    fireEvent.change(box(), { target: { value: 'e' } });
    fireEvent.keyDown(box(), { key: 'ArrowDown' });
    expect(screen.getByRole('option', { name: 'Denver' })).toHaveAttribute('aria-selected', 'true');
    // ↑ from the first wraps to the last.
    fireEvent.keyDown(box(), { key: 'ArrowUp' });
    const remote = screen.getByRole('option', { name: 'Remote' });
    expect(box()).toHaveAttribute('aria-activedescendant', remote.id);
    fireEvent.keyDown(box(), { key: 'Enter' });
    expect(box()).toHaveValue('Remote');
    expect(box()).toHaveAttribute('aria-expanded', 'false');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('picks with a click', () => {
    render(<LocationField />);
    fireEvent.change(box(), { target: { value: 'au' } });
    fireEvent.click(screen.getByRole('option', { name: 'Austin' }));
    expect(box()).toHaveValue('Austin');
  });

  it('closes with Escape, keeping the text, and leaves a second Escape alone', () => {
    render(<LocationField />);
    fireEvent.change(box(), { target: { value: 'Den' } });
    expect(fireEvent.keyDown(box(), { key: 'Escape' })).toBe(false);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(box()).toHaveValue('Den');
    // Not prevented, so a dialog around the field still gets it.
    expect(fireEvent.keyDown(box(), { key: 'Escape' })).toBe(true);
    expect(box()).toHaveValue('Den');
  });

  it('allows free text, and Enter with nothing highlighted submits', () => {
    const onSubmit = vi.fn();
    render(<LocationField onSubmit={onSubmit} />);
    fireEvent.change(box(), { target: { value: 'Lisbon' } });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    fireEvent.submit(box().closest('form')!);
    expect(onSubmit).toHaveBeenCalled();
    expect(box()).toHaveValue('Lisbon');
  });

  it('closes on Tab and on leaving the box', () => {
    render(<LocationField />);
    fireEvent.change(box(), { target: { value: 'e' } });
    fireEvent.keyDown(box(), { key: 'Tab' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    fireEvent.change(box(), { target: { value: 'en' } });
    fireEvent.blur(box());
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });
});

describe('SearchField suggestions', () => {
  const NAMES = ['Nina Alvarez', 'Sam Chen', 'Dani Okafor', 'Leo Park'];

  function Search({ onPick = () => undefined }: { onPick?: (value: string) => void }) {
    const [value, setValue] = useState('');
    return (
      <form onSubmit={(event) => event.preventDefault()}>
        <SearchField
          label="Find someone"
          value={value}
          onChange={setValue}
          suggestions={NAMES}
          onPick={onPick}
        />
      </form>
    );
  }

  const box = () => screen.getByRole('combobox', { name: 'Find someone' });
  const options = () => screen.queryAllByRole('option').map((option) => option.textContent);
  const type = (text: string) => fireEvent.change(box(), { target: { value: text } });

  it('is a combobox with list autocomplete and no datalist, closed until there are matches', () => {
    const { container } = render(<Search />);
    expect(container.querySelector('datalist')).toBeNull();
    expect(box()).toHaveAttribute('aria-autocomplete', 'list');
    expect(box()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    type('xyz');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    type('');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('lists only the matching suggestions as you type, in order, under the box', () => {
    render(<Search />);
    type('ni');
    const list = screen.getByRole('listbox', { name: 'Suggestions' });
    expect(box()).toHaveAttribute('aria-expanded', 'true');
    expect(box()).toHaveAttribute('aria-controls', list.id);
    expect(options()).toEqual(['Nina Alvarez', 'Dani Okafor']);
    expect(box()).not.toHaveAttribute('aria-activedescendant');
  });

  it('highlights with the arrow keys, keeping focus in the box, and picks with Enter', () => {
    const onPick = vi.fn();
    render(<Search onPick={onPick} />);
    box().focus();
    type('ni');

    fireEvent.keyDown(box(), { key: 'ArrowDown' });
    const [nina, dani] = screen.getAllByRole('option');
    expect(nina).toHaveAttribute('aria-selected', 'true');
    expect(box()).toHaveAttribute('aria-activedescendant', nina!.id);
    fireEvent.keyDown(box(), { key: 'ArrowDown' });
    expect(dani).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(box(), { key: 'ArrowDown' });
    expect(nina).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(box(), { key: 'ArrowUp' });
    expect(dani).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(box(), { key: 'ArrowUp' });
    expect(box()).toHaveFocus();

    fireEvent.keyDown(box(), { key: 'Enter' });
    expect(onPick).toHaveBeenCalledWith('Nina Alvarez');
    expect(box()).toHaveValue('Nina Alvarez');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('opens a closed list with ↓, highlighting the first match', () => {
    render(<Search />);
    type('sam');
    fireEvent.keyDown(box(), { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    fireEvent.keyDown(box(), { key: 'ArrowDown' });
    expect(screen.getByRole('option', { name: 'Sam Chen' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('picks a clicked option, without the box losing focus first', () => {
    const onPick = vi.fn();
    render(<Search onPick={onPick} />);
    type('leo');
    const option = screen.getByRole('option', { name: 'Leo Park' });
    // A mousedown that isn't prevented would move focus out of the box.
    expect(fireEvent.mouseDown(option)).toBe(false);
    fireEvent.click(option);
    expect(onPick).toHaveBeenCalledWith('Leo Park');
    expect(box()).toHaveValue('Leo Park');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('closes with Escape, then clears with a second Escape', () => {
    render(<Search />);
    type('ni');
    fireEvent.keyDown(box(), { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(box()).toHaveValue('ni');

    fireEvent.keyDown(box(), { key: 'Escape' });
    expect(box()).toHaveValue('');
  });

  it('closes on Tab or when the box loses focus', () => {
    render(<Search />);
    type('ni');
    fireEvent.keyDown(box(), { key: 'Tab' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    type('nin');
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    fireEvent.blur(box());
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('leaves Enter with nothing highlighted to the form, so typing a name out is not a pick', () => {
    const onPick = vi.fn();
    render(<Search onPick={onPick} />);
    type('Sam Chen');
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    // Not prevented, so the browser submits the form as usual.
    expect(fireEvent.keyDown(box(), { key: 'Enter' })).toBe(true);
    expect(onPick).not.toHaveBeenCalled();
  });
});

describe('SearchField ref', () => {
  it('gives the parent the input, to move focus to it', () => {
    const ref = createRef<HTMLInputElement>();
    render(<SearchField ref={ref} label="Search employees" value="" onChange={() => undefined} />);
    ref.current?.focus();
    expect(screen.getByRole('searchbox', { name: 'Search employees' })).toHaveFocus();
  });
});

describe('Select', () => {
  const options = [
    { value: 'engineering', label: 'Engineering (16)' },
    { value: 'design', label: 'Design (6)' },
  ];

  it('is a native select named by its label, with a placeholder option', () => {
    render(
      <Select
        label="Department"
        options={options}
        value=""
        onChange={() => undefined}
        placeholder="All departments"
      />,
    );
    const select = screen.getByRole('combobox', { name: 'Department' });
    expect(select.tagName).toBe('SELECT');
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'All departments',
      'Engineering (16)',
      'Design (6)',
    ]);
    expect(select).toHaveValue('');
  });

  it('can hide its label visually and still be named by it', () => {
    render(
      <Select label="Location" hideLabel options={options} value="" onChange={() => undefined} />,
    );
    expect(screen.getByText('Location')).toHaveClass('visually-hidden');
    expect(screen.getByRole('combobox', { name: 'Location' })).toBeInTheDocument();
  });

  it('calls onChange with the chosen value', () => {
    const onChange = vi.fn();
    render(<Select label="Department" options={options} value="" onChange={onChange} />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'design' } });
    expect(onChange).toHaveBeenCalledWith('design');
  });

  it('takes a given ID, and describes itself by its hint and problem, marked invalid', () => {
    render(
      <Select
        id="department"
        label="Department"
        options={options}
        value=""
        onChange={() => undefined}
        hint="Where they work"
        error="Choose a department."
      />,
    );
    const select = screen.getByRole('combobox', { name: 'Department' });
    expect(select).toHaveAttribute('id', 'department');
    expect(select).toHaveAttribute('aria-invalid', 'true');
    expect(select).toHaveAccessibleDescription('Where they work Choose a department.');
  });

  it('can be disabled', () => {
    render(
      <Select label="Department" options={options} value="" onChange={() => undefined} disabled />,
    );
    expect(screen.getByRole('combobox', { name: 'Department' })).toBeDisabled();
  });
});

describe('Tag', () => {
  it('shows its text, with no button when static', () => {
    render(<Tag>GraphQL</Tag>);
    expect(screen.getByText('GraphQL').className).toMatch(/tag--neutral/);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('has a labelled remove button when removable', () => {
    const onRemove = vi.fn();
    render(
      <Tag tone="accent" onRemove={onRemove}>
        GraphQL
      </Tag>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Remove GraphQL' }));
    expect(onRemove).toHaveBeenCalledOnce();
    expect(screen.getByText('GraphQL').className).toMatch(/tag--accent/);
  });
});
