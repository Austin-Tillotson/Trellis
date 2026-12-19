import { fireEvent, render, screen } from '@testing-library/react';
import { Calendar, Plus } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';
import { Avatar } from './Avatar';
import { Button } from './Button';
import { Card } from './Card';
import { EmptyState } from './EmptyState';
import { Icon } from './Icon';
import { IconButton } from './IconButton';
import { Pill } from './Pill';
import { Spinner } from './Spinner';

describe('IconButton', () => {
  it('is named and titled by its label, and clicks', () => {
    const onClick = vi.fn();
    render(<IconButton icon={Plus} label="Zoom in" onClick={onClick} />);
    const button = screen.getByRole('button', { name: 'Zoom in' });

    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();
    expect(button).toHaveAttribute('title', 'Zoom in');
    expect(button).toHaveAttribute('type', 'button');
    expect(button.textContent).toBe('');
    expect(button.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(button.className).toMatch(/icon-button/);
    expect(button.className).not.toMatch(/icon-button--sm/);
  });

  it('passes size, variant and disabled through to the button', () => {
    render(<IconButton icon={Plus} label="Zoom in" size="sm" variant="ghost" disabled />);
    const button = screen.getByRole('button', { name: 'Zoom in' });
    expect(button.className).toMatch(/icon-button--sm/);
    expect(button.className).toMatch(/button--sm/);
    expect(button.className).toMatch(/button--ghost/);
    expect(button).toBeDisabled();
  });
});

describe('Button', () => {
  it('is a plain button by default, and clicks', () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Save</Button>);
    const button = screen.getByRole('button', { name: 'Save' });

    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();
    expect(button).toHaveAttribute('type', 'button');
    expect(button.className).toMatch(/button--secondary/);
  });

  it('applies the variant and size', () => {
    render(
      <Button variant="primary" size="sm">
        Go
      </Button>,
    );
    const { className } = screen.getByRole('button', { name: 'Go' });
    expect(className).toMatch(/button--primary/);
    expect(className).toMatch(/button--sm/);
  });

  it('is busy and blocks clicks while loading, but keeps focus', () => {
    const onClick = vi.fn();
    const { rerender } = render(<Button onClick={onClick}>Load more</Button>);
    const button = screen.getByRole('button', { name: 'Load more' });
    button.focus();

    // Pressed: the page loads. A disabled button would drop focus to <body>; this one keeps it.
    rerender(
      <Button loading onClick={onClick}>
        Load more
      </Button>,
    );
    expect(button).toHaveFocus();
    expect(button).not.toBeDisabled();
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAttribute('aria-busy', 'true');
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();

    rerender(<Button onClick={onClick}>Load more</Button>);
    expect(button).not.toHaveAttribute('aria-disabled');
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("can't submit its form while loading", () => {
    const onSubmit = vi.fn((event: { preventDefault: () => void }) => event.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <Button type="submit" loading>
          Save
        </Button>
      </form>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('is really disabled with disabled, loading or not', () => {
    const onClick = vi.fn();
    render(
      <>
        <Button disabled onClick={onClick}>
          Save
        </Button>
        <Button disabled loading onClick={onClick}>
          Saving
        </Button>
      </>,
    );
    for (const name of ['Save', 'Saving']) {
      const button = screen.getByRole('button', { name });
      expect(button).toBeDisabled();
      expect(button).not.toHaveAttribute('aria-disabled');
      fireEvent.click(button);
    }
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe('Avatar', () => {
  it('shows the initials on the given colour, hidden from screen readers', () => {
    const { container } = render(<Avatar initials="SC" color="rgb(96, 165, 250)" size="lg" />);
    const avatar = container.firstElementChild as HTMLElement;

    expect(avatar).toHaveTextContent('SC');
    expect(avatar).toHaveStyle({ backgroundColor: 'rgb(96, 165, 250)' });
    expect(avatar).toHaveAttribute('aria-hidden', 'true');
    expect(avatar.className).toMatch(/avatar--lg/);
  });
});

describe('Card', () => {
  it('is a section labelled by its title, with actions', () => {
    render(
      <Card title="Team" actions={<a href="/people">View all</a>}>
        Body
      </Card>,
    );
    expect(screen.getByRole('region', { name: 'Team' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Team' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View all' })).toBeInTheDocument();
    expect(screen.getByText('Body')).toBeInTheDocument();
  });

  it('has no header without a title or actions', () => {
    const { container } = render(<Card>Only a body</Card>);
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
    expect(container.querySelector('section')).not.toHaveAttribute('aria-labelledby');
  });
});

describe('Pill', () => {
  it('shows its label in the chosen tone', () => {
    render(<Pill tone="warning">Pending</Pill>);
    expect(screen.getByText('Pending').className).toMatch(/pill--warning/);
  });
});

describe('Spinner', () => {
  it('is decorative without a label', () => {
    const { container } = render(<Spinner />);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
  });

  it('announces its label', () => {
    render(<Spinner label="Loading people" />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading people');
  });
});

describe('EmptyState', () => {
  it('shows the title, explanation and action', () => {
    render(
      <EmptyState title="No requests" action={<button type="button">Request time off</button>}>
        Nothing to approve.
      </EmptyState>,
    );
    expect(screen.getByText('No requests')).toBeInTheDocument();
    expect(screen.getByText('Nothing to approve.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Request time off' })).toBeInTheDocument();
  });
});

describe('Icon', () => {
  it('draws a decorative SVG in the current colour', () => {
    const { container } = render(<Icon icon={Calendar} size={20} />);
    const svg = container.querySelector('svg');

    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveAttribute('stroke', 'currentColor');
    expect(svg).toHaveAttribute('width', '20');
    expect(svg?.childElementCount).toBeGreaterThan(0);
  });

  it('uses the Trellis default size and stroke', () => {
    const { container } = render(<Icon icon={Calendar} />);
    const svg = container.querySelector('svg');

    expect(svg).toHaveAttribute('width', '16');
    expect(svg).toHaveAttribute('stroke-width', '1.75');
  });
});
