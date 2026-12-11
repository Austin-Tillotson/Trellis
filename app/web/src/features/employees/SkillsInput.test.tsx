import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { SkillsInput } from './SkillsInput';

function Example({ initial = ['React', 'CSS'] }: { initial?: string[] }) {
  const [skills, setSkills] = useState(initial);
  return (
    <SkillsInput
      label="Skills"
      value={skills}
      onChange={setSkills}
      suggestions={['GraphQL', 'React', 'TypeScript']}
    />
  );
}

const box = () => screen.getByRole('combobox', { name: 'Skills' });
const added = () =>
  within(screen.getByRole('list', { name: 'Skills added' }))
    .getAllByRole('listitem')
    .map((item) => item.textContent);

function typeAndPress(text: string, key: string) {
  fireEvent.change(box(), { target: { value: text } });
  fireEvent.keyDown(box(), { key });
}

describe('SkillsInput', () => {
  it('shows the skills as removable tags, with a count', () => {
    render(<Example />);
    expect(added()).toEqual(['React', 'CSS']);
    expect(screen.getByText('2 / 10')).toBeInTheDocument();
    expect(box()).toHaveAccessibleDescription(/Press Enter or comma to add a skill\. 2 \/ 10/);
  });

  it('adds with Enter or comma, spelled like a suggestion', () => {
    render(<Example />);
    typeAndPress('graphql', 'Enter');
    typeAndPress(' Go ', ',');
    expect(added()).toEqual(['React', 'CSS', 'GraphQL', 'Go']);
    expect(box()).toHaveValue('');
    expect(screen.getByText('4 / 10')).toBeInTheDocument();
  });

  it('adds names typed or pasted with commas, keeping the text after the last', () => {
    render(<Example />);
    fireEvent.change(box(), { target: { value: 'Go, Rust, Ty' } });
    expect(added()).toEqual(['React', 'CSS', 'Go', 'Rust']);
    expect(box()).toHaveValue(' Ty');
  });

  it('adds what was typed when leaving the box', () => {
    render(<Example />);
    fireEvent.change(box(), { target: { value: 'Go' } });
    fireEvent.blur(box());
    expect(added()).toEqual(['React', 'CSS', 'Go']);
  });

  it('refuses a duplicate, saying why and keeping the text', () => {
    render(<Example />);
    typeAndPress('css', 'Enter');
    expect(added()).toEqual(['React', 'CSS']);
    expect(box()).toHaveValue('css');
    expect(box()).toHaveAttribute('aria-invalid', 'true');
    expect(box()).toHaveAccessibleDescription(/CSS is already added\./);

    fireEvent.change(box(), { target: { value: 'cs' } });
    expect(box()).not.toHaveAttribute('aria-invalid');
  });

  it('refuses an eleventh skill', () => {
    render(<Example initial={Array.from({ length: 10 }, (_, i) => `Skill ${i}`)} />);
    typeAndPress('Go', 'Enter');
    expect(added()).toHaveLength(10);
    expect(screen.getByText('Choose at most 10 skills.')).toBeInTheDocument();
  });

  it('removes with a tag’s button, then focuses the box', () => {
    render(<Example />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove React' }));
    expect(added()).toEqual(['CSS']);
    expect(box()).toHaveFocus();
  });

  it('removes the last skill with Backspace in the empty box only', () => {
    render(<Example />);
    fireEvent.change(box(), { target: { value: 'G' } });
    fireEvent.keyDown(box(), { key: 'Backspace' });
    expect(added()).toEqual(['React', 'CSS']);

    fireEvent.change(box(), { target: { value: '' } });
    fireEvent.keyDown(box(), { key: 'Backspace' });
    expect(added()).toEqual(['React']);
  });

  it('suggests only skills not added yet', () => {
    const { container } = render(<Example />);
    const options = [...container.querySelectorAll('datalist option')].map((o) =>
      o.getAttribute('value'),
    );
    expect(options).toEqual(['GraphQL', 'TypeScript']);
    expect(box()).toHaveAttribute('list', container.querySelector('datalist')?.id);
  });
});
