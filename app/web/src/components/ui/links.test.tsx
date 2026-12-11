import { fireEvent, render, screen } from '@testing-library/react';
import { Mail } from 'lucide-react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { ButtonLink } from './ButtonLink';
import { Dialog } from './Dialog';
import { Tag } from './Tag';

describe('ButtonLink', () => {
  it('is a real link styled as a button', () => {
    render(
      <ButtonLink href="mailto:a@b.dev" icon={Mail} size="sm" variant="primary">
        Email
      </ButtonLink>,
    );
    const link = screen.getByRole('link', { name: 'Email' });
    expect(link).toHaveAttribute('href', 'mailto:a@b.dev');
    expect(link.className).toMatch(/button--primary/);
    expect(link.className).toMatch(/button--sm/);
  });
});

describe('Tag as a link', () => {
  it('links to the path, named by linkLabel', () => {
    render(
      <MemoryRouter>
        <Tag to="/employees?skill=1" linkLabel="Show employees with GraphQL">
          GraphQL
        </Tag>
      </MemoryRouter>,
    );
    const link = screen.getByRole('link', { name: 'Show employees with GraphQL' });
    expect(link).toHaveAttribute('href', '/employees?skill=1');
    expect(link).toHaveTextContent('GraphQL');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('is named by its text without linkLabel', () => {
    render(
      <MemoryRouter>
        <Tag to="/x">GraphQL</Tag>
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: 'GraphQL' })).toBeInTheDocument();
  });
});

describe('Dialog flush', () => {
  it('marks the body flush only when asked', () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <Dialog open title="Profile" onClose={onClose}>
        <p>Body</p>
      </Dialog>,
    );
    expect(screen.getByText('Body').parentElement?.className).not.toMatch(/dialog__body--flush/);
    rerender(
      <Dialog open title="Profile" onClose={onClose} flush>
        <p>Body</p>
      </Dialog>,
    );
    expect(screen.getByText('Body').parentElement?.className).toMatch(/dialog__body--flush/);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalled();
  });
});
