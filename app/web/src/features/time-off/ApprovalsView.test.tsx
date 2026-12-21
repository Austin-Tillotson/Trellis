import { ApolloLink } from '@apollo/client';
import { MockLink } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../test/a11y';
import { createCache } from '../../lib/apollo';
import {
  approveConflictMock,
  approveMock,
  decision,
  denyConflictMock,
  denyMock,
  LEO_MOVE,
  NINA_TRIP,
  queueMock,
  RAVI_SICK,
  recentMock,
  SAM_DECIDED,
} from '../../test/approvals';
import { pinToday } from '../../test/timeOff';
import { timeOffRoutes } from '../../test/timeOffRoutes';
import { viewerMock } from '../../test/viewer';
import { ApprovalQueueQuery } from './queries';

beforeEach(pinToday);
afterEach(() => {
  vi.useRealTimers();
});

/** The Approvals tab as Jordan, with the queue, recent decisions and `mocks` after them. */
function renderApprovals(
  queue = [NINA_TRIP, LEO_MOVE, RAVI_SICK],
  mocks: MockLink.MockedResponse[] = [],
  recent = [SAM_DECIDED],
) {
  const router = createMemoryRouter(timeOffRoutes, { initialEntries: ['/time-off/approvals'] });
  const operations: string[] = [];
  const recorder = new ApolloLink((operation, forward) => {
    operations.push(operation.operationName ?? '');
    return forward(operation);
  });
  render(
    <MockedProvider
      link={ApolloLink.from([
        recorder,
        new MockLink([
          viewerMock('MANAGER', queue.length),
          queueMock(queue),
          recentMock(recent),
          ...mocks,
        ]),
      ])}
      cache={createCache()}
    >
      <RouterProvider router={router} />
    </MockedProvider>,
  );
  return { router, operations };
}

/** A card, by the requester's name. */
const card = (name: string) => screen.getByRole('article', { name });
const findCard = (name: string) => screen.findByRole('article', { name });
const status = () =>
  screen.getAllByRole('status').find((element) => element.textContent !== '') ?? null;

/** The mocks for the refetches after a decision: the new queue, decisions and count. */
const afterDecision = (queue: (typeof NINA_TRIP)[], recent: ReturnType<typeof decision>[]) => [
  queueMock(queue),
  recentMock(recent),
  viewerMock('MANAGER', queue.length),
];

describe('ApprovalsView', () => {
  it('shows each waiting request with its dates, note, impact and warnings', async () => {
    renderApprovals();
    const nina = await findCard('Nina Alvarez');
    expect(screen.getByRole('heading', { name: 'Waiting on you · 3' })).toBeInTheDocument();
    expect(screen.getByText('Oldest first')).toBeInTheDocument();
    expect(within(nina).getByRole('link', { name: 'Nina Alvarez' })).toHaveAttribute(
      'href',
      '/employees/e-nina',
    );
    expect(within(nina).getByText('Vacation')).toBeInTheDocument();
    expect(nina).toHaveTextContent('Dec 21 – 31 · 7 working days · submitted 2 days ago');
    expect(nina).toHaveTextContent('“Visiting family in Spain.”');
    expect(nina).toHaveTextContent('Balance after: 4 of 20 days');
    expect(nina).toHaveTextContent('Team on Dec 23: 2 of 4 in');
    expect(nina).toHaveTextContent('Overlaps with your own time off');
    expect(within(nina).queryByText('Started')).not.toBeInTheDocument();

    const leo = card('Leo Park');
    expect(leo).toHaveTextContent('Jan 4 – 5, 2027 · 2 working days · submitted today');
    expect(leo).toHaveTextContent('Balance after: 1 of 4 days');
    expect(leo).not.toHaveTextContent('Overlaps');

    const ravi = card('Ravi Kumar');
    expect(within(ravi).getByText('Started')).toBeInTheDocument();
    expect(ravi).toHaveTextContent('submitted Oct 1');
    expect(ravi).not.toHaveTextContent('Team on');

    // The tab's count comes from the viewer, like the nav badge.
    expect(screen.getByRole('link', { name: 'Approvals, 3 waiting' })).toBeInTheDocument();
  });

  it('puts Recently decided in a box that scrolls sideways, so it never widens the page', async () => {
    renderApprovals();
    await findCard('Nina Alvarez');
    const table = await screen.findByRole('table', { name: 'Recently decided' });
    expect(table.parentElement?.className).toMatch(/data-table-scroll/);
  });

  it('passes the axe checks with the queue, impact and recent decisions loaded', async () => {
    renderApprovals();
    await findCard('Nina Alvarez');
    await expectNoA11yViolations();
  });

  it('passes the axe checks with the deny dialog open', async () => {
    renderApprovals();
    const leo = await findCard('Leo Park');
    fireEvent.click(within(leo).getByRole('button', { name: "Deny Leo Park's personal" }));
    screen.getByRole('dialog', { name: 'Deny request?' });
    await expectNoA11yViolations();
  });

  it('lists recent decisions', async () => {
    renderApprovals();
    const table = await screen.findByRole('table', { name: 'Recently decided' });
    const row = (await within(table).findByRole('rowheader', { name: /Sam Chen/ })).closest('tr')!;
    expect(row).toHaveTextContent('Dec 1 – 4');
    expect(row).toHaveTextContent('Vacation');
    expect(row).toHaveTextContent('Approved');
    expect(row).toHaveTextContent('Nov 20');
  });

  it('approves at once, refetches everything, announces it and moves focus to the next card', async () => {
    const { operations } = renderApprovals(undefined, [
      approveMock('r-nina'),
      ...afterDecision([LEO_MOVE, RAVI_SICK], [decision(NINA_TRIP, 'APPROVED'), SAM_DECIDED]),
    ]);
    const nina = await findCard('Nina Alvarez');
    fireEvent.click(within(nina).getByRole('button', { name: "Approve Nina Alvarez's vacation" }));
    await waitFor(() => expect(nina).not.toBeInTheDocument());
    await waitFor(() => expect(card('Leo Park')).toHaveFocus());
    expect(status()).toHaveTextContent("Approved Nina Alvarez's vacation");
    expect(screen.getByRole('heading', { name: 'Waiting on you · 2' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Approvals, 2 waiting' })).toBeInTheDocument();
    expect(
      within(screen.getByRole('table', { name: 'Recently decided' })).getByRole('rowheader', {
        name: /Nina Alvarez/,
      }),
    ).toBeInTheDocument();
    expect(operations.filter((name) => name === 'Viewer')).toHaveLength(2);
  });

  it('denies through the dialog, which needs a reason', async () => {
    const { operations } = renderApprovals(undefined, [
      denyMock('r-leo', 'Release week.'),
      ...afterDecision([NINA_TRIP, RAVI_SICK], [decision(LEO_MOVE, 'DENIED'), SAM_DECIDED]),
    ]);
    const leo = await findCard('Leo Park');
    fireEvent.click(within(leo).getByRole('button', { name: "Deny Leo Park's personal" }));
    const dialog = screen.getByRole('dialog', { name: 'Deny request?' });
    expect(dialog).toHaveTextContent(
      "Leo Park's personal, Jan 4 – 5, 2027. Leo will see your reason.",
    );

    fireEvent.click(within(dialog).getByRole('button', { name: 'Deny request' }));
    const reason = within(dialog).getByLabelText('Reason');
    expect(reason).toHaveAccessibleDescription(/Give a reason for denying\./);
    expect(reason).toHaveFocus();
    expect(operations).not.toContain('DenyTimeOffRequest');

    fireEvent.change(reason, { target: { value: '  Release week. ' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Deny request' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(leo).not.toBeInTheDocument();
    // Leo was in the middle, so the next card is Ravi's.
    await waitFor(() => expect(card('Ravi Kumar')).toHaveFocus());
    expect(status()).toHaveTextContent("Denied Leo Park's personal");
  });

  it('moves focus to the previous card when the last one leaves, then to the empty state', async () => {
    renderApprovals(
      [NINA_TRIP, LEO_MOVE],
      [
        approveMock('r-leo'),
        ...afterDecision([NINA_TRIP], [decision(LEO_MOVE, 'APPROVED')]),
        approveMock('r-nina'),
        ...afterDecision([], [decision(NINA_TRIP, 'APPROVED'), decision(LEO_MOVE, 'APPROVED')]),
      ],
    );
    const leo = await findCard('Leo Park');
    fireEvent.click(within(leo).getByRole('button', { name: "Approve Leo Park's personal" }));
    await waitFor(() => expect(card('Nina Alvarez')).toHaveFocus());
    fireEvent.click(screen.getByRole('button', { name: "Approve Nina Alvarez's vacation" }));
    const empty = await screen.findByText("You're all caught up");
    await waitFor(() => expect(empty.closest('[tabindex="-1"]')).toHaveFocus());
    expect(screen.getByRole('heading', { name: 'Waiting on you · 0' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Approvals' })).toBeInTheDocument();
  });

  it('keeps a card that can’t be approved, with the API’s message on it', async () => {
    const message = 'Approving would take Leo over their personal allowance.';
    renderApprovals(undefined, [
      approveConflictMock('r-leo', message),
      ...afterDecision([NINA_TRIP, LEO_MOVE, RAVI_SICK], [SAM_DECIDED]),
    ]);
    const leo = await findCard('Leo Park');
    fireEvent.click(within(leo).getByRole('button', { name: "Approve Leo Park's personal" }));
    expect(await within(leo).findByRole('alert')).toHaveTextContent(message);
    // Refetched, and still waiting: the message stays on the card.
    await waitFor(() =>
      expect(within(leo).getByRole('button', { name: /^Approve/ })).toBeEnabled(),
    );
    expect(card('Leo Park')).toHaveTextContent(message);
  });

  it('announces an already-decided request when the refetch removes its card', async () => {
    renderApprovals(undefined, [
      approveConflictMock('r-nina', 'Already decided'),
      ...afterDecision([LEO_MOVE, RAVI_SICK], [SAM_DECIDED]),
    ]);
    const nina = await findCard('Nina Alvarez');
    fireEvent.click(within(nina).getByRole('button', { name: "Approve Nina Alvarez's vacation" }));
    await waitFor(() => expect(nina).not.toBeInTheDocument());
    await waitFor(() =>
      expect(status()).toHaveTextContent("Nina Alvarez's vacation: Already decided"),
    );
    await waitFor(() => expect(card('Leo Park')).toHaveFocus());
  });

  it('moves focus on after a deny that fails because the card was already decided (IMP-060)', async () => {
    renderApprovals(undefined, [
      denyConflictMock('r-leo', 'Release week.', 'Already decided'),
      ...afterDecision([NINA_TRIP, RAVI_SICK], [SAM_DECIDED]),
    ]);
    const leo = await findCard('Leo Park');
    fireEvent.click(within(leo).getByRole('button', { name: "Deny Leo Park's personal" }));
    const dialog = screen.getByRole('dialog', { name: 'Deny request?' });
    fireEvent.change(within(dialog).getByLabelText('Reason'), {
      target: { value: 'Release week.' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Deny request' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Already decided');
    // The refetch removes the card while the dialog is still open: focus waits for it to close.
    await waitFor(() => expect(leo).not.toBeInTheDocument());
    expect(card('Ravi Kumar')).not.toHaveFocus();

    // The footer's Close (the header's ✕ has the same name).
    fireEvent.click(within(dialog).getAllByRole('button', { name: 'Close' }).at(-1)!);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    // Leo was in the middle, so the next card is Ravi's.
    await waitFor(() => expect(card('Ravi Kumar')).toHaveFocus());
  });

  it('shows the empty state, and no decisions yet', async () => {
    renderApprovals([], [], []);
    expect(await screen.findByText("You're all caught up")).toBeInTheDocument();
    expect(await screen.findByText('No decisions yet.')).toBeInTheDocument();
  });

  it('shows an error with Retry when the queue fails', async () => {
    const router = createMemoryRouter(timeOffRoutes, { initialEntries: ['/time-off/approvals'] });
    render(
      <MockedProvider
        mocks={[
          viewerMock('MANAGER', 1),
          { request: { query: ApprovalQueueQuery }, error: new Error('offline') },
          queueMock([LEO_MOVE]),
          recentMock([]),
        ]}
        cache={createCache()}
      >
        <RouterProvider router={router} />
      </MockedProvider>,
    );
    expect(await screen.findByText("Couldn't load your approvals")).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await findCard('Leo Park')).toBeInTheDocument();
  });
});
