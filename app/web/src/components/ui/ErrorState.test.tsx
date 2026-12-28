import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useRef, useState } from 'react';
import { describe, expect, it } from 'vitest';
import { ErrorState } from './ErrorState';
import { useFocusAfterRetry } from './useFocusAfterRetry';

/** A widget that fails, then loads on Retry (or fails again with `failAgain`). */
function Widget({ heading = true, failAgain = false }) {
  const [failed, setFailed] = useState(true);
  return (
    <section aria-label="Approvals">
      {heading && <h2>Approvals</h2>}
      {failed ? (
        <ErrorState title="Couldn't load approvals" onRetry={() => setFailed(failAgain)} />
      ) : (
        <p>3 waiting on you</p>
      )}
    </section>
  );
}

const retry = () => screen.getByRole('button', { name: 'Retry' });

describe('ErrorState', () => {
  it('moves focus from Retry to the region heading when the retry works', async () => {
    render(<Widget />);
    retry().focus();
    fireEvent.click(retry());
    await screen.findByText('3 waiting on you');
    const heading = screen.getByRole('heading', { name: 'Approvals' });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(heading).toHaveAttribute('tabindex', '-1');
  });

  it('moves focus to the region itself when it has no heading', async () => {
    render(<Widget heading={false} />);
    retry().focus();
    fireEvent.click(retry());
    await screen.findByText('3 waiting on you');
    await waitFor(() => expect(screen.getByRole('region', { name: 'Approvals' })).toHaveFocus());
  });

  it('keeps focus on Retry when the retry fails again', () => {
    render(<Widget failAgain />);
    retry().focus();
    fireEvent.click(retry());
    expect(retry()).toHaveFocus();
  });

  it('leaves focus alone when Retry was clicked without focus on it', async () => {
    render(
      <>
        <button type="button">Elsewhere</button>
        <Widget />
      </>,
    );
    const elsewhere = screen.getByRole('button', { name: 'Elsewhere' });
    elsewhere.focus();
    fireEvent.click(retry());
    await screen.findByText('3 waiting on you');
    expect(elsewhere).toHaveFocus();
  });

  it('makes the title a heading of the given level', () => {
    render(<ErrorState title="Couldn't load your account" headingLevel={1} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      "Couldn't load your account",
    );
  });

  it('keeps the title a paragraph by default', () => {
    render(<ErrorState title="Couldn't load approvals" />);
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });
});

/** A card whose Retry sits in a line that goes on success, like the sidebar's user card. */
function UserCard() {
  const [failed, setFailed] = useState(true);
  const cardRef = useRef<HTMLDivElement>(null);
  const onRetry = useFocusAfterRetry(() => setFailed(false), cardRef);
  return (
    <div ref={cardRef} data-testid="card">
      {failed ? (
        <button type="button" onClick={onRetry}>
          Retry
        </button>
      ) : (
        'Jordan Reyes'
      )}
    </div>
  );
}

describe('useFocusAfterRetry', () => {
  it('moves focus to the given container when it has no heading', async () => {
    render(<UserCard />);
    retry().focus();
    fireEvent.click(retry());
    await screen.findByText('Jordan Reyes');
    await waitFor(() => expect(screen.getByTestId('card')).toHaveFocus());
  });
});
