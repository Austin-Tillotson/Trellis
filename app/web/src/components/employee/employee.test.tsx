import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { DepartmentLabel } from './DepartmentLabel';
import { PersonSummary } from './PersonSummary';

const nina = {
  displayName: 'Nina Alvarez',
  initials: 'NA',
  avatarColor: 'rgb(240, 171, 252)',
  jobTitle: 'Senior Software Engineer',
};

describe('DepartmentLabel', () => {
  it("shows the name after a decorative square in the department's colour", () => {
    const { container } = render(<DepartmentLabel name="Engineering" color="rgb(124, 131, 255)" />);
    expect(container).toHaveTextContent('Engineering');
    const swatch = container.querySelector('[aria-hidden="true"]');
    expect(swatch).toHaveStyle({ backgroundColor: 'rgb(124, 131, 255)' });
  });
});

describe('PersonSummary', () => {
  it('shows the name and job title as text without `to`', () => {
    render(<PersonSummary person={nina} />);
    expect(screen.getByText('Nina Alvarez').tagName).toBe('STRONG');
    expect(screen.getByText('Senior Software Engineer')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('makes the name a link with `to`, and keeps the avatar out of its name', () => {
    render(
      <MemoryRouter>
        <PersonSummary person={nina} to="/employees/123" size="sm" />
      </MemoryRouter>,
    );
    const link = screen.getByRole('link', { name: 'Nina Alvarez' });
    expect(link).toHaveAttribute('href', '/employees/123');
    expect(screen.getByText('NA')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText('NA').className).toMatch(/avatar--sm/);
  });

  it('marks the link as current when asked', () => {
    render(
      <MemoryRouter>
        <PersonSummary person={nina} to="/employees/123" current />
        <PersonSummary person={{ ...nina, displayName: 'Other' }} to="/employees/456" />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: 'Nina Alvarez' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(screen.getByRole('link', { name: 'Other' })).not.toHaveAttribute('aria-current');
  });

  it('leaves out an empty job title', () => {
    const { container } = render(<PersonSummary person={{ ...nina, jobTitle: null }} />);
    expect(container).toHaveTextContent(/^NANina Alvarez$/);
  });
});
