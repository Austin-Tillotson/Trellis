import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '../../test/a11y';
import { DemoNotice } from './DemoNotice';

describe('DemoNotice', () => {
  it('reads as its text alone, with the icon hidden', async () => {
    const { container } = render(
      <DemoNotice id="note">Posts are visible to every visitor and reset every night.</DemoNotice>,
    );
    const note = container.querySelector('p')!;
    expect(note).toHaveAttribute('id', 'note');
    expect(note).toHaveTextContent(/^Posts are visible to every visitor and reset every night\.$/);
    expect(note.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    // Static text: no live region, landmark or role of its own.
    expect(note).not.toHaveAttribute('role');
    expect(note).not.toHaveAttribute('aria-live');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });
});
