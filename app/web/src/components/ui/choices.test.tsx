import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Checkbox } from './Checkbox';
import { DateField } from './DateField';
import { Meter } from './Meter';
import { RadioCards } from './RadioCards';
import { SegmentedControl } from './SegmentedControl';

describe('DateField', () => {
  it('is a native date input named by its label, with min and max', () => {
    render(
      <DateField
        label="From"
        value="2027-02-15"
        min="2026-12-15"
        max="2027-12-31"
        onChange={() => undefined}
      />,
    );
    const input = screen.getByLabelText('From');
    expect(input).toHaveAttribute('type', 'date');
    expect(input).toHaveValue('2027-02-15');
    expect(input).toHaveAttribute('min', '2026-12-15');
    expect(input).toHaveAttribute('max', '2027-12-31');
    expect(input).not.toHaveAttribute('aria-invalid');
    expect(input).not.toHaveAttribute('aria-describedby');
  });

  it('reports the new ISO date, and an empty string when cleared', () => {
    const onChange = vi.fn();
    render(<DateField id="to" label="To" value="2027-02-15" onChange={onChange} />);
    expect(screen.getByLabelText('To')).toHaveAttribute('id', 'to');
    const input = screen.getByLabelText('To');
    fireEvent.change(input, { target: { value: '2027-02-19' } });
    fireEvent.change(input, { target: { value: '' } });
    expect(onChange.mock.calls).toEqual([['2027-02-19'], ['']]);
  });

  it('describes the field with its hint and error, and marks it invalid', () => {
    render(
      <DateField
        label="To"
        value="2027-02-10"
        hint="Your last day off"
        error="The end date can't be before the start date."
        onChange={() => undefined}
      />,
    );
    const input = screen.getByLabelText('To');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription(
      "Your last day off The end date can't be before the start date.",
    );
  });
});

describe('RadioCards', () => {
  const OPTIONS = [
    { value: 'VACATION', label: 'Vacation', description: '12.5 days left' },
    { value: 'SICK', label: 'Sick', description: '6 days left' },
    { value: 'PERSONAL', label: 'Personal' },
  ] as const;

  function TypeChooser({ onChange }: { onChange?: (value: string) => void }) {
    const [value, setValue] = useState<(typeof OPTIONS)[number]['value'] | null>('VACATION');
    return (
      <RadioCards
        legend="Type"
        options={OPTIONS}
        value={value}
        onChange={(next) => {
          setValue(next);
          onChange?.(next);
        }}
      />
    );
  }

  it('is a group of real radios named by its legend, one per card, in one radio group', () => {
    render(<TypeChooser />);
    const group = screen.getByRole('group', { name: 'Type' });
    const radios = within(group).getAllByRole('radio');
    expect(radios).toHaveLength(3);
    // One name, so the browser treats them as one group: arrow keys move between them.
    expect(new Set(radios.map((radio) => radio.getAttribute('name'))).size).toBe(1);
    expect(screen.getByRole('radio', { name: /Vacation/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Vacation' })).toHaveAccessibleDescription(
      '12.5 days left',
    );
    expect(screen.getByRole('radio', { name: 'Personal' })).not.toHaveAttribute('aria-describedby');
    expect(screen.getByRole('radio', { name: 'Personal' })).not.toBeChecked();
  });

  it('changes the choice when a card is picked', () => {
    const onChange = vi.fn();
    render(<TypeChooser onChange={onChange} />);
    fireEvent.click(screen.getByText('Sick'));
    expect(onChange).toHaveBeenCalledWith('SICK');
    expect(screen.getByRole('radio', { name: /Sick/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /Vacation/ })).not.toBeChecked();
  });

  it('names and describes a radio whose value has a space', () => {
    render(
      <RadioCards
        legend="Which half"
        options={[
          { value: 'half day', label: 'Half day', description: 'Morning or afternoon' },
          { value: 'full day', label: 'Full day' },
        ]}
        value="half day"
        onChange={() => undefined}
      />,
    );
    const half = screen.getByRole('radio', { name: 'Half day' });
    expect(half).toHaveAttribute('value', 'half day');
    expect(half).toBeChecked();
    expect(half).toHaveAccessibleDescription('Morning or afternoon');
    expect(screen.getByRole('radio', { name: 'Full day' })).not.toBeChecked();
  });

  it('can start with nothing chosen, and describes the group with its error', () => {
    render(
      <RadioCards
        legend="Type"
        options={OPTIONS}
        value={null}
        error="Pick a type."
        onChange={() => undefined}
      />,
    );
    expect(
      screen.getAllByRole('radio').every((radio) => !(radio as HTMLInputElement).checked),
    ).toBe(true);
    expect(screen.getByRole('group', { name: 'Type' })).toHaveAccessibleDescription('Pick a type.');
  });

  it('gives its ID to the chosen radio (else the first), to move focus to the group', () => {
    const { rerender } = render(
      <RadioCards id="type" legend="Type" options={OPTIONS} value="SICK" onChange={() => {}} />,
    );
    expect(screen.getByRole('radio', { name: 'Sick' })).toHaveAttribute('id', 'type');
    rerender(
      <RadioCards id="type" legend="Type" options={OPTIONS} value={null} onChange={() => {}} />,
    );
    expect(screen.getByRole('radio', { name: 'Vacation' })).toHaveAttribute('id', 'type');
  });

  it('can be locked, saying why', () => {
    const onChange = vi.fn();
    render(
      <RadioCards
        legend="Type"
        options={OPTIONS}
        value="VACATION"
        onChange={onChange}
        disabled
        hint="Locked for now."
      />,
    );
    const group = screen.getByRole('group', { name: 'Type' });
    expect(group).toBeDisabled();
    expect(group).toHaveAccessibleDescription('Locked for now.');
    for (const radio of within(group).getAllByRole('radio')) expect(radio).toBeDisabled();
    expect(screen.getByRole('radio', { name: 'Vacation' })).toBeChecked();
  });
});

describe('Checkbox', () => {
  it('is a native checkbox named by its label and described by its hint', () => {
    render(
      <Checkbox
        label="Half day"
        hint="The first or last day"
        checked={false}
        onChange={() => undefined}
      />,
    );
    const box = screen.getByRole('checkbox', { name: 'Half day' });
    expect(box).not.toBeChecked();
    expect(box).toHaveAccessibleDescription('The first or last day');
  });

  it('toggles when its label is clicked', () => {
    function Toggle() {
      const [checked, setChecked] = useState(false);
      return <Checkbox label="Half day" checked={checked} onChange={setChecked} />;
    }
    render(<Toggle />);
    fireEvent.click(screen.getByText('Half day'));
    expect(screen.getByRole('checkbox', { name: 'Half day' })).toBeChecked();
    fireEvent.click(screen.getByText('Half day'));
    expect(screen.getByRole('checkbox', { name: 'Half day' })).not.toBeChecked();
  });

  it('can be disabled', () => {
    render(<Checkbox label="Locked" checked disabled onChange={() => undefined} />);
    expect(screen.getByRole('checkbox', { name: 'Locked' })).toBeDisabled();
  });
});

describe('SegmentedControl', () => {
  const WHEN = [
    { value: 'UPCOMING', label: 'Upcoming' },
    { value: 'PAST', label: 'Past' },
    { value: 'ALL', label: 'All' },
  ] as const;

  it('is a radio group named by its hidden label, with the chosen option checked', () => {
    render(
      <SegmentedControl
        label="Which requests"
        options={WHEN}
        value="PAST"
        onChange={() => undefined}
      />,
    );
    const group = screen.getByRole('radiogroup', { name: 'Which requests' });
    const radios = within(group).getAllByRole('radio');
    expect(radios.map((radio) => radio.getAttribute('value'))).toEqual(['UPCOMING', 'PAST', 'ALL']);
    expect(new Set(radios.map((radio) => radio.getAttribute('name'))).size).toBe(1);
    expect(screen.getByRole('radio', { name: 'Past' })).toBeChecked();
    expect(screen.queryByText('Which requests')).not.toBeInTheDocument();
  });

  it('reports the option picked', () => {
    const onChange = vi.fn();
    render(
      <SegmentedControl
        label="Which requests"
        options={WHEN}
        value="UPCOMING"
        onChange={onChange}
      />,
    );
    fireEvent.click(screen.getByRole('radio', { name: 'All' }));
    expect(onChange).toHaveBeenCalledWith('ALL');
  });
});

describe('Meter', () => {
  it('is a meter named and voiced by its label, with its numbers', () => {
    render(<Meter value={12.5} max={20} label="12.5 of 20 days left" />);
    const meter = screen.getByRole('meter', { name: '12.5 of 20 days left' });
    expect(meter).toHaveAttribute('aria-valuemin', '0');
    expect(meter).toHaveAttribute('aria-valuemax', '20');
    expect(meter).toHaveAttribute('aria-valuenow', '12.5');
    expect(meter).toHaveAttribute('aria-valuetext', '12.5 of 20 days left');
    expect(meter.firstElementChild).toHaveStyle({ width: '62.5%' });
  });

  it.each<[number, number, string, string]>([
    [-1, 8, '0', '0%'],
    [30, 20, '20', '100%'],
    [0, 0, '0', '0%'],
  ])('keeps %d of %d inside the bar', (value, max, now, width) => {
    render(<Meter value={value} max={max} label="Balance" tone="danger" />);
    const meter = screen.getByRole('meter', { name: 'Balance' });
    expect(meter).toHaveAttribute('aria-valuenow', now);
    expect(meter.firstElementChild).toHaveStyle({ width });
  });
});
