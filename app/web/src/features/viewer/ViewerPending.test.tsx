import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '../../test/a11y';
import type { ViewerState } from './useViewer';
import { ViewerPending } from './ViewerPending';

const state = (overrides: Partial<ViewerState>): ViewerState => ({
  viewer: undefined,
  loading: false,
  error: undefined,
  pendingApprovalCount: 0,
  unreadAnnouncementCount: 0,
  retry: () => undefined,
  ...overrides,
});

describe('ViewerPending', () => {
  it('makes the error the page h1 and moves focus to it', async () => {
    render(<ViewerPending viewerState={state({ error: new Error('down') })} />);
    const heading = screen.getByRole('heading', { level: 1, name: "Couldn't load your account" });
    expect(heading).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    await expectNoA11yViolations();
  });

  it('shows the loading skeleton without a heading, announcing Loading', () => {
    render(<ViewerPending viewerState={state({ loading: true })} />);
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Loading');
  });
});
