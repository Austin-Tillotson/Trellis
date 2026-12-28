import { ApolloLink } from '@apollo/client';
import { MockLink } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../test/a11y';
import { createCache } from '../../lib/apollo';
import {
  approverMock,
  balancesMock,
  BALANCES,
  NEXT_YEAR_BALANCES,
  leaveRequest,
  pinToday,
  previewMock,
  requestInput,
  requestsMock,
  requestTimeOffMock,
  upcomingHolidaysMock,
} from '../../test/timeOff';
import { timeOffRoutes } from '../../test/timeOffRoutes';
import { viewerMock } from '../../test/viewer';
import { RequestTimeOffMutation } from './queries';

beforeEach(pinToday);
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** The Time off page with the request dialog open, as Sam. Returns the router and operations. */
function renderDialog(mocks: MockLink.MockedResponse[], url = '/time-off?request=new') {
  const router = createMemoryRouter(timeOffRoutes, { initialEntries: [url] });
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
          viewerMock('EMPLOYEE'),
          balancesMock(),
          upcomingHolidaysMock(),
          requestsMock('UPCOMING', []),
          approverMock(),
          balancesMock(NEXT_YEAR_BALANCES, 2027),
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

const dialog = () => screen.getByRole('dialog', { name: 'Request time off' });
/** The header's button (the empty requests list has a link with the same name, after it). */
const headerRequestLink = () => screen.getAllByRole('link', { name: 'Request time off' })[0]!;
const submitButton = () => within(dialog()).getByRole('button', { name: 'Submit request' });
const pickDates = (from: string, to?: string) => {
  fireEvent.change(within(dialog()).getByLabelText('From'), { target: { value: from } });
  if (to) fireEvent.change(within(dialog()).getByLabelText('To'), { target: { value: to } });
};

describe('RequestTimeOffDialog', () => {
  it('opens from ?request=new with Vacation chosen, the balances, and who decides', async () => {
    renderDialog([]);
    expect(await screen.findByRole('dialog', { name: 'Request time off' })).toBeInTheDocument();
    expect(within(dialog()).getByRole('radio', { name: 'Vacation' })).toBeChecked();
    // The balances may arrive after the dialog opens.
    await waitFor(() =>
      expect(within(dialog()).getByRole('radio', { name: 'Sick' })).toHaveAccessibleDescription(
        '6 days left',
      ),
    );
    expect(
      await within(dialog()).findByText('Your request will go to Marcus Lee for approval.'),
    ).toBeInTheDocument();
    expect(within(dialog()).getByLabelText('Note for your manager (optional)')).toHaveAttribute(
      'placeholder',
      'Anything Marcus should know?',
    );
    expect(
      within(dialog()).getByText('Pick your dates to see how many working days this uses.'),
    ).toBeInTheDocument();
    expect(submitButton()).toBeEnabled();
    // Half days only come up once there are dates.
    expect(within(dialog()).queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('passes the axe checks while open', async () => {
    renderDialog([]);
    await screen.findByRole('dialog', { name: 'Request time off' });
    await waitFor(() =>
      expect(within(dialog()).getByRole('radio', { name: 'Sick' })).toHaveAccessibleDescription(
        '6 days left',
      ),
    );
    await expectNoA11yViolations();
  });

  it('fills To from From, previews the cost, and names holidays and teammates who are out', async () => {
    const input = requestInput({ startDate: '2027-02-15', endDate: '2027-02-19' });
    renderDialog([
      previewMock(requestInput({ startDate: '2027-02-15', endDate: '2027-02-15' }), { days: 0 }),
      previewMock(input, {
        days: 4,
        remainingAfter: 2.5,
        holidays: [{ id: 'h-presidents', date: '2027-02-15', name: "Presidents' Day" }],
        teammatesOut: [{ name: 'Ravi Kumar', startDate: '2027-02-17', endDate: '2027-02-25' }],
      }),
    ]);
    await screen.findByRole('dialog', { name: 'Request time off' });
    pickDates('2027-02-15');
    expect(within(dialog()).getByLabelText('To')).toHaveValue('2027-02-15');
    // One day: a single choice of which part of it.
    expect(within(dialog()).getByRole('radiogroup', { name: 'Day' })).toBeInTheDocument();

    pickDates('2027-02-15', '2027-02-19');
    expect(
      within(dialog()).getByRole('checkbox', { name: 'Start at midday on the first day' }),
    ).not.toBeChecked();
    expect(
      within(dialog()).getByRole('checkbox', { name: 'End at midday on the last day' }),
    ).toBeInTheDocument();
    expect(await within(dialog()).findByText('4 working days')).toBeInTheDocument();
    expect(dialog()).toHaveTextContent("Feb 15 – 19, 2027 · Presidents' Day isn't counted");
    expect(dialog()).toHaveTextContent('2.5 daysvacation left after');
    expect(dialog()).toHaveTextContent('Ravi Kumar is also out Feb 17 – 19, 2027.');
    // Announced once, as one sentence, from the settled preview.
    expect(within(dialog()).getByRole('status')).toHaveTextContent(
      "4 working days, Feb 15 – 19, 2027, Presidents' Day isn't counted. 2.5 days vacation left after.",
    );

    // Changing a date empties it until the new preview arrives: no old count with new dates.
    fireEvent.change(within(dialog()).getByLabelText('To'), { target: { value: '2027-02-18' } });
    expect(within(dialog()).getByRole('status')).toBeEmptyDOMElement();
  });

  it('shows the preview’s problems under their fields; Submit focuses the first and sends nothing', async () => {
    const input = requestInput();
    const { operations } = renderDialog([
      previewMock(requestInput({ endDate: '2027-02-15' })),
      previewMock(input, {
        problems: [
          {
            field: 'startDate',
            message: 'You already have time off on Feb 16, 2027 (Vacation, pending).',
          },
          { field: 'type', message: 'You have 2 vacation days left; this needs 5.' },
        ],
      }),
    ]);
    await screen.findByRole('dialog', { name: 'Request time off' });
    pickDates('2027-02-15', '2027-02-19');
    const from = within(dialog()).getByLabelText('From');
    await waitFor(() => expect(from).toHaveAttribute('aria-invalid', 'true'));
    expect(from).toHaveAccessibleDescription(
      'You already have time off on Feb 16, 2027 (Vacation, pending).',
    );
    expect(within(dialog()).getByRole('group', { name: 'Type' })).toHaveAccessibleDescription(
      'You have 2 vacation days left; this needs 5.',
    );
    // Still enabled, so it can explain itself: Type comes first in the form.
    expect(submitButton()).toBeEnabled();
    fireEvent.click(submitButton());
    expect(within(dialog()).getByRole('radio', { name: 'Vacation' })).toHaveFocus();
    expect(operations).not.toContain('RequestTimeOff');
    expect(dialog()).toBeInTheDocument();
  });

  it('asks for the dates when Submit is pressed without them', async () => {
    const { operations } = renderDialog([]);
    await screen.findByRole('dialog', { name: 'Request time off' });
    fireEvent.click(submitButton());
    const from = within(dialog()).getByLabelText('From');
    expect(from).toHaveFocus();
    expect(from).toHaveAccessibleDescription('Pick a start date.');
    expect(within(dialog()).getByLabelText('To')).toHaveAccessibleDescription('Pick an end date.');
    expect(operations).not.toContain('RequestTimeOff');
  });

  it('drops a stale preview’s problem, so Submit right after fixing a date sends (IMP-058)', async () => {
    const fixed = requestInput({ startDate: '2027-02-16' });
    const { operations } = renderDialog([
      previewMock(requestInput({ endDate: '2027-02-15' })),
      previewMock(requestInput(), {
        problems: [{ field: 'startDate', message: 'Pick a day that isn’t a holiday.' }],
      }),
      requestTimeOffMock(fixed),
      requestsMock('UPCOMING', []),
      balancesMock(BALANCES),
    ]);
    await screen.findByRole('dialog', { name: 'Request time off' });
    pickDates('2027-02-15', '2027-02-19');
    const from = within(dialog()).getByLabelText('From');
    await waitFor(() =>
      expect(from).toHaveAccessibleDescription('Pick a day that isn’t a holiday.'),
    );
    // Fixed, and sent before the new preview is even asked for.
    pickDates('2027-02-16');
    expect(from).not.toHaveAccessibleDescription('Pick a day that isn’t a holiday.');
    fireEvent.click(submitButton());
    expect(from).not.toHaveFocus();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(operations).toContain('RequestTimeOff');
  });

  it('hides the heads-up while the preview for new dates loads (IMP-058)', async () => {
    renderDialog([
      previewMock(requestInput({ endDate: '2027-02-15' })),
      previewMock(requestInput(), {
        teammatesOut: [{ name: 'Ravi Kumar', startDate: '2027-02-17', endDate: '2027-02-18' }],
      }),
      {
        ...previewMock(requestInput({ startDate: '2027-03-01', endDate: '2027-03-05' })),
        delay: 60_000,
      },
    ]);
    await screen.findByRole('dialog', { name: 'Request time off' });
    pickDates('2027-02-15', '2027-02-19');
    expect(
      await within(dialog()).findByText('Ravi Kumar is also out Feb 17 – 18, 2027.'),
    ).toBeInTheDocument();
    pickDates('2027-03-01', '2027-03-05');
    expect(within(dialog()).queryByText(/Ravi Kumar/)).not.toBeInTheDocument();
    // Still loading after the debounce: the old absences don't come back clipped to March.
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(within(dialog()).queryByText(/Ravi Kumar/)).not.toBeInTheDocument();
    expect(dialog()).toHaveTextContent('5 working days');
  });

  it('focuses the chosen type when the type has a problem (IMP-059)', async () => {
    renderDialog([
      previewMock(requestInput({ type: 'SICK', endDate: '2027-02-15' })),
      previewMock(requestInput({ type: 'SICK' }), {
        problems: [{ field: 'type', message: 'You have 1 sick day left; this needs 5.' }],
      }),
    ]);
    await screen.findByRole('dialog', { name: 'Request time off' });
    const sick = within(dialog()).getByRole('radio', { name: 'Sick' });
    fireEvent.click(sick);
    pickDates('2027-02-15', '2027-02-19');
    await waitFor(() =>
      expect(within(dialog()).getByRole('group', { name: 'Type' })).toHaveAccessibleDescription(
        'You have 1 sick day left; this needs 5.',
      ),
    );
    fireEvent.click(submitButton());
    expect(sick).toHaveFocus();
  });

  it('focuses the chosen part of the day when it has a problem (IMP-059)', async () => {
    const afternoon = requestInput({ endDate: '2027-02-15', startsMidday: true });
    renderDialog([
      previewMock(requestInput({ endDate: '2027-02-15' })),
      previewMock(afternoon, {
        problems: [{ field: 'startsMidday', message: 'Half days aren’t allowed here.' }],
      }),
    ]);
    await screen.findByRole('dialog', { name: 'Request time off' });
    pickDates('2027-02-15');
    const option = within(dialog()).getByRole('radio', { name: 'Afternoon' });
    fireEvent.click(option);
    expect(await within(dialog()).findByText('Half days aren’t allowed here.')).toBeInTheDocument();
    fireEvent.click(submitButton());
    expect(option).toHaveFocus();
  });

  it('focuses To when only To is missing', async () => {
    const { operations } = renderDialog([]);
    await screen.findByRole('dialog', { name: 'Request time off' });
    pickDates('2027-02-15');
    fireEvent.change(within(dialog()).getByLabelText('To'), { target: { value: '' } });
    fireEvent.click(submitButton());
    const to = within(dialog()).getByLabelText('To');
    expect(to).toHaveFocus();
    expect(to).toHaveAccessibleDescription('Pick an end date.');
    expect(within(dialog()).getByLabelText('From')).not.toHaveAttribute('aria-invalid', 'true');
    expect(operations).not.toContain('RequestTimeOff');
  });

  it('sends while the preview is still loading, leaving the checks to the API', async () => {
    const input = requestInput();
    const { operations } = renderDialog([
      requestTimeOffMock(input),
      requestsMock('UPCOMING', []),
      balancesMock(BALANCES),
    ]);
    await screen.findByRole('dialog', { name: 'Request time off' });
    pickDates('2027-02-15', '2027-02-19');
    // Straight away: the preview hasn't even been asked for yet (it waits 300 ms).
    fireEvent.click(submitButton());
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(operations).toContain('RequestTimeOff');
    expect(operations).not.toContain('LeaveRequestPreview');
  });

  it('shows the balances of the year From is in, naming it', async () => {
    renderDialog([previewMock(requestInput({ endDate: '2027-02-15' }))]);
    await screen.findByRole('dialog', { name: 'Request time off' });
    const vacation = () => within(dialog()).getByRole('radio', { name: 'Vacation' });
    await waitFor(() => expect(vacation()).toHaveAccessibleDescription('6.5 days left'));
    pickDates('2027-02-15');
    await waitFor(() => expect(vacation()).toHaveAccessibleDescription('20 days left in 2027'));
    // Back to this year when From moves back.
    pickDates('2026-12-21');
    await waitFor(() => expect(vacation()).toHaveAccessibleDescription('6.5 days left'));
  });

  it('sends the request, refetching, and closes with an announcement', async () => {
    const input = requestInput({ note: 'Ski trip' });
    const { router, operations } = renderDialog([
      previewMock(requestInput({ endDate: '2027-02-15', note: 'Ski trip' })),
      previewMock(requestInput({ endDate: '2027-02-15' })),
      previewMock(input),
      requestTimeOffMock(input),
      requestsMock('UPCOMING', [
        leaveRequest({
          id: 'r-new',
          startDate: '2027-02-15',
          endDate: '2027-02-19',
          days: 5,
          note: 'Ski trip',
          submittedAt: '2026-12-15T19:00:00.000Z',
        }),
      ]),
      balancesMock(BALANCES),
    ]);
    await screen.findByRole('dialog', { name: 'Request time off' });
    pickDates('2027-02-15', '2027-02-19');
    fireEvent.change(within(dialog()).getByLabelText('Note for your manager (optional)'), {
      target: { value: '  Ski trip ' },
    });
    // The note is trimmed, so the input matches the mocks.
    expect(await within(dialog()).findByText('5 working days')).toBeInTheDocument();
    fireEvent.click(submitButton());

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(router.state.location.search).toBe('');
    expect(screen.getByText('Request sent to Marcus Lee')).toHaveAttribute('role', 'status');
    expect(await screen.findByText('Submitted Dec 15 · “Ski trip”')).toBeInTheDocument();
    expect(operations).toContain('RequestTimeOff');
    expect(operations.filter((name) => name === 'MyLeaveBalances').length).toBeGreaterThanOrEqual(
      2,
    );
  });

  it('keeps the dialog open with a race’s problem under its field, and focuses it', async () => {
    const input = requestInput();
    renderDialog([
      previewMock(requestInput({ endDate: '2027-02-15' })),
      previewMock(input),
      {
        request: { query: RequestTimeOffMutation, variables: { input } },
        result: {
          errors: [
            {
              message: 'Check the request.',
              extensions: {
                code: 'BAD_USER_INPUT',
                fieldErrors: { startDate: 'You already have time off on some of these days.' },
              },
            },
          ],
        },
      },
    ]);
    await screen.findByRole('dialog', { name: 'Request time off' });
    pickDates('2027-02-15', '2027-02-19');
    await waitFor(() => expect(submitButton()).toBeEnabled());
    fireEvent.click(submitButton());
    const from = within(dialog()).getByLabelText('From');
    await waitFor(() =>
      expect(from).toHaveAccessibleDescription('You already have time off on some of these days.'),
    );
    expect(from).toHaveFocus();
    expect(dialog()).toBeInTheDocument();
  });

  it('asks before discarding anything entered, and closes at once when nothing is', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const { router } = renderDialog([previewMock(requestInput({ endDate: '2027-02-15' }))]);
    await screen.findByRole('dialog', { name: 'Request time off' });
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(confirm).not.toHaveBeenCalled();
    expect(router.state.location.search).toBe('');

    fireEvent.click(headerRequestLink());
    await screen.findByRole('dialog', { name: 'Request time off' });
    pickDates('2027-02-15');
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Cancel' }));
    expect(confirm).toHaveBeenCalledWith('Discard this request?');
    expect(dialog()).toBeInTheDocument();

    confirm.mockReturnValue(true);
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('starts afresh each time it opens', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderDialog([previewMock(requestInput({ type: 'SICK', endDate: '2027-02-15' }))]);
    await screen.findByRole('dialog', { name: 'Request time off' });
    fireEvent.click(within(dialog()).getByRole('radio', { name: 'Sick' }));
    pickDates('2027-02-15');
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    fireEvent.click(headerRequestLink());
    await screen.findByRole('dialog', { name: 'Request time off' });
    expect(within(dialog()).getByRole('radio', { name: 'Vacation' })).toBeChecked();
    expect(within(dialog()).getByLabelText('From')).toHaveValue('');
  });
});
