import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ErrorState } from './ErrorState';
import { PageHeader } from './PageHeader';
import { Skeleton } from './Skeleton';

describe('PageHeader', () => {
  it("renders the page's one h1, with the description and actions", () => {
    render(
      <PageHeader
        title="Employees"
        description="50 people across 7 departments"
        actions={<button type="button">Export</button>}
      />,
    );
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: 'Employees' })).toBeInTheDocument();
    expect(screen.getByText('50 people across 7 departments')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Export' })).toBeInTheDocument();
  });

  it('leaves out the description and actions when not given', () => {
    const { container } = render(<PageHeader title="Employees" />);
    expect(container.querySelector('p')).toBeNull();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('Skeleton', () => {
  it('is hidden from screen readers and sized as asked', () => {
    const { container } = render(<Skeleton width={120} height={12} />);
    const skeleton = container.firstElementChild as HTMLElement;
    expect(skeleton).toHaveAttribute('aria-hidden', 'true');
    expect(skeleton).toHaveStyle({ width: '120px', height: '12px' });
    expect(skeleton.className).toMatch(/skeleton--line/);
  });

  it('makes a circle as tall as it is wide', () => {
    const { container } = render(<Skeleton shape="circle" width={32} />);
    const skeleton = container.firstElementChild as HTMLElement;
    expect(skeleton).toHaveStyle({ width: '32px', height: '32px' });
    expect(skeleton.className).toMatch(/skeleton--circle/);
  });
});

describe('ErrorState', () => {
  it('is announced, and its Retry button calls onRetry', () => {
    const onRetry = vi.fn();
    render(<ErrorState title="Couldn't load employees" onRetry={onRetry} />);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent("Couldn't load employees");
    expect(alert).toHaveTextContent('Check your connection and try again.');

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('shows a busy Retry while retrying, and no button without onRetry', () => {
    const { rerender } = render(
      <ErrorState title="Failed" onRetry={() => undefined} retrying>
        Custom text.
      </ErrorState>,
    );
    expect(screen.getByRole('button', { name: 'Retry' })).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByText('Custom text.')).toBeInTheDocument();

    rerender(<ErrorState title="Failed" />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
