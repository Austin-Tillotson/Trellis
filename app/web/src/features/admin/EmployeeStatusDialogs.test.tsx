import { InMemoryCache } from '@apollo/client';
import type { MockLink } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../test/a11y';
import {
  adminEmployeeMock,
  adminFormOptionsMock,
  adminRecord,
  JORDAN_OPTION,
} from '../../test/admin';
import { EmployeeEditorPage } from './EmployeeEditorPage';
import {
  AdminEmployeeQuery,
  DeactivateEmployeeMutation,
  DeactivationImpactQuery,
  ManagerCandidatesQuery,
  ReactivateEmployeeMutation,
} from './queries';

const RECORD = adminRecord(1);
const ID = RECORD.id;
const DEACTIVATED = adminRecord(1, {
  status: 'DEACTIVATED',
  deactivatedAt: '2026-12-19T17:00:00.000Z',
  canDeactivate: false,
});

/** Someone who has left, named as a deactivated person's old manager. */
const RAVI = {
  ...JORDAN_OPTION,
  id: '5b0e7f6a-4d7c-5d1e-9f3a-2c4b8a6d1e01',
  displayName: 'Ravi Kumar',
  initials: 'RK',
} as const;

const REPORT = {
  __typename: 'Employee',
  id: 'b6a1f0c2-8e5d-5f4a-9b3c-7d2e1a0f9c11',
  displayName: 'Tom Becker',
  initials: 'TB',
  avatarColor: '#7c83ff',
} as const;

/** The picker's list, for any search. */
const candidatesMock: MockLink.MockedResponse = {
  request: { query: ManagerCandidatesQuery, variables: () => true },
  maxUsageCount: Number.POSITIVE_INFINITY,
  result: { data: { managerCandidates: [JORDAN_OPTION] } },
};

function impactMock(counts: {
  reports?: (typeof REPORT)[];
  pending?: number;
  waiting?: number;
  upcoming?: number;
}): MockLink.MockedResponse {
  return {
    request: { query: DeactivationImpactQuery, variables: { id: ID } },
    result: {
      data: {
        deactivationImpact: {
          __typename: 'DeactivationImpact',
          activeDirectReports: counts.reports ?? [],
          pendingRequestCount: counts.pending ?? 0,
          waitingOnThemCount: counts.waiting ?? 0,
          upcomingApprovedCount: counts.upcoming ?? 0,
        },
      },
    },
  };
}

/** A mutation answering with `result`, recording each request's variables. */
function sendMock(
  query: typeof DeactivateEmployeeMutation | typeof ReactivateEmployeeMutation,
  sent: Record<string, unknown>[],
  result: MockLink.MockedResponse['result'],
): MockLink.MockedResponse {
  return {
    request: {
      query,
      variables: (variables: Record<string, unknown>) => {
        sent.push(variables);
        return true;
      },
    },
    result,
  };
}

function failure(message: string, extensions: Record<string, unknown>) {
  return { errors: [{ message, extensions }] };
}

function renderEditor(mocks: MockLink.MockedResponse[], cache = new InMemoryCache()) {
  const router = createMemoryRouter(
    [
      {
        element: <EmployeeEditorPage />,
        children: [{ path: '/admin/employees/:employeeId' }],
      },
    ],
    { initialEntries: [`/admin/employees/${ID}`] },
  );
  render(
    <MockedProvider mocks={[adminFormOptionsMock(), candidatesMock, ...mocks]} cache={cache}>
      <RouterProvider router={router} />
    </MockedProvider>,
  );
}

/** Opens a dialog from the header button, as a keyboard press would: focus first. */
async function open(label: 'Deactivate' | 'Reactivate') {
  const button = await screen.findByRole('button', { name: label });
  button.focus();
  fireEvent.click(button);
  return screen.getByRole('dialog');
}

async function pick(dialog: HTMLElement, label: string) {
  const picker = within(dialog).getByRole('combobox', { name: label });
  fireEvent.click(picker);
  await within(dialog).findByRole('option', { name: /Jordan Reyes/ });
  fireEvent.keyDown(picker, { key: 'ArrowDown' });
  fireEvent.keyDown(picker, { key: 'Enter' });
  expect(picker).toHaveValue('Jordan Reyes');
  return picker;
}

const confirm = (dialog: HTMLElement, label: string) =>
  fireEvent.click(within(dialog).getByRole('button', { name: label }));

/** The footer's status region, which says what just happened. */
const footerStatus = () =>
  screen
    .getByRole('button', { name: 'Save changes' })
    .parentElement!.querySelector('[role="status"]')!;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-20T17:00:00Z'));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Deactivate', () => {
  it("isn't offered for someone who can't be deactivated", async () => {
    renderEditor([adminEmployeeMock(ID, adminRecord(1, { canDeactivate: false }))]);
    await screen.findByRole('heading', { level: 1, name: 'Person 1' });
    expect(screen.queryByRole('button', { name: 'Deactivate' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reactivate' })).not.toBeInTheDocument();
  });

  it('passes the axe checks with the dialog open', async () => {
    renderEditor([
      adminEmployeeMock(ID, RECORD),
      impactMock({ reports: [REPORT], pending: 1, waiting: 3, upcoming: 2 }),
    ]);
    const dialog = await open('Deactivate');
    await within(dialog).findByText('1 direct report needs a new manager');
    await expectNoA11yViolations();
  });

  it('shows what would change, needs a new manager for the reports, then deactivates', async () => {
    const sent: Record<string, unknown>[] = [];
    renderEditor([
      adminEmployeeMock(ID, RECORD),
      impactMock({ reports: [REPORT], pending: 1, waiting: 3, upcoming: 2 }),
      sendMock(DeactivateEmployeeMutation, sent, {
        data: { deactivateEmployee: DEACTIVATED },
      }),
    ]);
    const dialog = await open('Deactivate');
    expect(within(dialog).getByRole('heading', { name: 'Deactivate Person 1?' })).toBeVisible();
    expect(
      await within(dialog).findByText('1 direct report needs a new manager'),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('listitem')).toHaveTextContent('Tom Becker');
    expect(within(dialog).getByText('1 pending request will be cancelled.')).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        '3 pending requests from their reports will move to the new manager.',
      ),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText('2 upcoming approved days off stay as they are.'),
    ).toBeInTheDocument();

    // Without a new manager, nothing is sent.
    confirm(dialog, 'Deactivate');
    const picker = within(dialog).getByRole('combobox', { name: 'New manager for their reports' });
    expect(picker).toHaveAccessibleDescription(/Choose who their direct reports will report to\./);
    expect(picker).toHaveFocus();
    expect(sent).toEqual([]);

    await pick(dialog, 'New manager for their reports');
    expect(picker).not.toHaveAttribute('aria-invalid', 'true');
    confirm(dialog, 'Deactivate');

    await waitFor(() => expect(dialog).not.toHaveAttribute('open'));
    expect(sent).toEqual([{ id: ID, reassignReportsTo: JORDAN_OPTION.id }]);
    expect(footerStatus()).toHaveTextContent('Person 1 deactivated');
    expect(screen.getByText(/^Deactivated/)).toBeInTheDocument();
    // Focus is back on the header button, which now offers the opposite.
    expect(screen.getByRole('button', { name: 'Reactivate' })).toHaveFocus();
    expect(screen.queryByRole('link', { name: 'View profile' })).not.toBeInTheDocument();
  });

  it("forgets the moved reports' cached records, without remounting the open form", async () => {
    const cache = new InMemoryCache();
    // Tom's editor was opened earlier: his record, under the person being deactivated.
    const tom = adminRecord(2, {
      employee: { id: REPORT.id, displayName: 'Tom Becker' },
      id: REPORT.id,
    });
    cache.writeQuery({
      query: AdminEmployeeQuery,
      variables: { id: REPORT.id },
      data: { adminEmployee: tom },
    });
    renderEditor(
      [
        adminEmployeeMock(ID, RECORD),
        impactMock({ reports: [REPORT] }),
        sendMock(DeactivateEmployeeMutation, [], { data: { deactivateEmployee: DEACTIVATED } }),
      ],
      cache,
    );
    const jobTitle = await screen.findByLabelText('Job title');
    fireEvent.change(jobTitle, { target: { value: 'Staff Engineer' } });

    const dialog = await open('Deactivate');
    await within(dialog).findByText('1 direct report needs a new manager');
    await pick(dialog, 'New manager for their reports');
    confirm(dialog, 'Deactivate');
    await waitFor(() => expect(dialog).not.toHaveAttribute('open'));

    expect(cache.readQuery({ query: AdminEmployeeQuery, variables: { id: REPORT.id } })).toBeNull();
    expect(cache.extract()[`AdminEmployee:${REPORT.id}`]).toBeUndefined();
    // The open form is the same one, with its edit.
    expect(screen.getByLabelText('Job title')).toBe(jobTitle);
    expect(jobTitle).toHaveValue('Staff Engineer');
    expect(cache.readQuery({ query: AdminEmployeeQuery, variables: { id: ID } })).not.toBeNull();
  });

  it('needs no new manager without reports, and leaves out the counts that are zero', async () => {
    const sent: Record<string, unknown>[] = [];
    renderEditor([
      adminEmployeeMock(ID, RECORD),
      impactMock({ pending: 2 }),
      sendMock(DeactivateEmployeeMutation, sent, {
        data: { deactivateEmployee: DEACTIVATED },
      }),
    ]);
    const dialog = await open('Deactivate');
    expect(
      await within(dialog).findByText('2 pending requests will be cancelled.'),
    ).toBeInTheDocument();
    expect(within(dialog).queryByRole('combobox')).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/will move to the new manager/)).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/as they are/)).not.toBeInTheDocument();

    confirm(dialog, 'Deactivate');
    await waitFor(() => expect(dialog).not.toHaveAttribute('open'));
    expect(sent).toEqual([{ id: ID, reassignReportsTo: null }]);
  });

  it('reloads what would change after a conflict, showing the new reports', async () => {
    const sent: Record<string, unknown>[] = [];
    renderEditor([
      adminEmployeeMock(ID, RECORD),
      adminEmployeeMock(ID, RECORD),
      impactMock({}),
      impactMock({ reports: [REPORT] }),
      sendMock(
        DeactivateEmployeeMutation,
        sent,
        failure('The reporting line changed while you were editing. Reload and try again.', {
          code: 'CONFLICT',
        }),
      ),
    ]);
    const dialog = await open('Deactivate');
    // Loaded: nothing to choose, as they have no reports yet.
    await waitFor(() =>
      expect(within(dialog).queryByText('Loading what this would change')).not.toBeInTheDocument(),
    );
    expect(within(dialog).queryByRole('combobox')).not.toBeInTheDocument();
    confirm(dialog, 'Deactivate');

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'The reporting line changed while you were editing. Reload and try again.',
    );
    // Someone was given a report meanwhile: now they need a new manager.
    expect(
      await within(dialog).findByText('1 direct report needs a new manager'),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('combobox', { name: 'New manager for their reports' }),
    ).toBeInTheDocument();
    expect(dialog).toHaveAttribute('open');
    expect(sent).toHaveLength(1);
  });

  it("shows the API's problem with the new manager under the picker", async () => {
    const sent: Record<string, unknown>[] = [];
    renderEditor([
      adminEmployeeMock(ID, RECORD),
      impactMock({ reports: [REPORT] }),
      sendMock(
        DeactivateEmployeeMutation,
        sent,
        failure('Invalid input.', {
          code: 'BAD_USER_INPUT',
          fieldErrors: {
            reassignReportsTo: "Choose an active manager outside this person's team.",
          },
        }),
      ),
    ]);
    const dialog = await open('Deactivate');
    await within(dialog).findByText('1 direct report needs a new manager');
    const picker = await pick(dialog, 'New manager for their reports');
    confirm(dialog, 'Deactivate');

    await waitFor(() =>
      expect(picker).toHaveAccessibleDescription(
        /Choose an active manager outside this person's team\./,
      ),
    );
    expect(picker).toHaveFocus();
    expect(dialog).toHaveAttribute('open');
  });

  it('closes the open list on Escape first, leaving the next Escape to the dialog', async () => {
    renderEditor([adminEmployeeMock(ID, RECORD), impactMock({ reports: [REPORT] })]);
    const dialog = await open('Deactivate');
    await within(dialog).findByText('1 direct report needs a new manager');
    const picker = within(dialog).getByRole('combobox', { name: 'New manager for their reports' });
    fireEvent.click(picker);
    await within(dialog).findByRole('listbox');

    // `false`: the combobox kept this Escape from the dialog.
    expect(fireEvent.keyDown(picker, { key: 'Escape' })).toBe(false);
    expect(within(dialog).queryByRole('listbox')).not.toBeInTheDocument();
    expect(dialog).toHaveAttribute('open');
    expect(fireEvent.keyDown(picker, { key: 'Escape' })).toBe(true);
  });

  it('with text typed and nothing picked: closes the list, then clears the text, then the dialog', async () => {
    renderEditor([adminEmployeeMock(ID, RECORD), impactMock({ reports: [REPORT] })]);
    const dialog = await open('Deactivate');
    await within(dialog).findByText('1 direct report needs a new manager');
    const picker = within(dialog).getByRole('combobox', { name: 'New manager for their reports' });
    fireEvent.change(picker, { target: { value: 'jor' } });
    await within(dialog).findByRole('listbox');

    // First: the list closes; the text stays.
    expect(fireEvent.keyDown(picker, { key: 'Escape' })).toBe(false);
    expect(within(dialog).queryByRole('listbox')).not.toBeInTheDocument();
    expect(picker).toHaveValue('jor');
    expect(dialog).toHaveAttribute('open');

    // Second: the text clears (nothing was picked); the dialog stays.
    expect(fireEvent.keyDown(picker, { key: 'Escape' })).toBe(false);
    expect(picker).toHaveValue('');
    expect(dialog).toHaveAttribute('open');

    // Third: left to the dialog, whose cancel (what the browser sends on Escape) closes it.
    expect(fireEvent.keyDown(picker, { key: 'Escape' })).toBe(true);
    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    await waitFor(() => expect(dialog).not.toHaveAttribute('open'));
    expect(screen.getByRole('button', { name: 'Deactivate' })).toHaveFocus();
  });
});

describe('Reactivate', () => {
  it('passes the axe checks with the dialog open', async () => {
    renderEditor([adminEmployeeMock(ID, DEACTIVATED)]);
    await open('Reactivate');
    await expectNoA11yViolations();
  });

  it('brings them back under their old manager when that manager is still active', async () => {
    const sent: Record<string, unknown>[] = [];
    renderEditor([
      adminEmployeeMock(ID, DEACTIVATED),
      sendMock(ReactivateEmployeeMutation, sent, { data: { reactivateEmployee: RECORD } }),
    ]);
    const dialog = await open('Reactivate');
    expect(within(dialog).getByRole('heading', { name: 'Reactivate Person 1?' })).toBeVisible();
    expect(
      within(dialog).getByText(
        'They’ll appear in the directory and org chart again, reporting to Jordan Reyes.',
      ),
    ).toBeInTheDocument();
    expect(within(dialog).queryByRole('combobox')).not.toBeInTheDocument();

    confirm(dialog, 'Reactivate');
    await waitFor(() => expect(dialog).not.toHaveAttribute('open'));
    expect(sent).toEqual([{ id: ID, managerId: null }]);
    expect(footerStatus()).toHaveTextContent('Person 1 reactivated');
    expect(screen.getByRole('button', { name: 'Deactivate' })).toHaveFocus();
    expect(screen.getByRole('link', { name: 'View profile' })).toBeInTheDocument();
  });

  it('needs a new manager when the old one has left, and the form takes them', async () => {
    const sent: Record<string, unknown>[] = [];
    renderEditor([
      adminEmployeeMock(
        ID,
        adminRecord(1, { ...DEACTIVATED, manager: RAVI, employee: { manager: null } }),
      ),
      sendMock(ReactivateEmployeeMutation, sent, { data: { reactivateEmployee: RECORD } }),
    ]);
    const formPicker = await screen.findByRole('combobox', { name: 'Manager' });
    expect(formPicker).toHaveValue('Ravi Kumar');
    // An edit the dialog leaves alone.
    fireEvent.change(screen.getByLabelText('Job title'), { target: { value: 'Staff Engineer' } });

    const dialog = await open('Reactivate');
    expect(within(dialog).getByText('Their old manager is no longer active.')).toBeInTheDocument();
    expect(
      within(dialog).getByText('They’ll appear in the directory and org chart again.'),
    ).toBeInTheDocument();
    confirm(dialog, 'Reactivate');
    const picker = within(dialog).getByRole('combobox', { name: 'New manager' });
    await waitFor(() =>
      expect(picker).toHaveAccessibleDescription(
        /Their old manager is no longer active\. Choose a new manager\./,
      ),
    );
    expect(sent).toEqual([]);

    await pick(dialog, 'New manager');
    confirm(dialog, 'Reactivate');
    await waitFor(() => expect(dialog).not.toHaveAttribute('open'));
    expect(sent).toEqual([{ id: ID, managerId: JORDAN_OPTION.id }]);

    // The form now starts from the new manager, and the pending edit is still there and said
    // nothing over the status.
    expect(formPicker).toHaveValue('Jordan Reyes');
    expect(screen.getByLabelText('Job title')).toHaveValue('Staff Engineer');
    expect(footerStatus()).toHaveTextContent('Person 1 reactivated');
  });

  it("asks for a new manager when the API says the old one can't take them back", async () => {
    const sent: Record<string, unknown>[] = [];
    renderEditor([
      adminEmployeeMock(ID, DEACTIVATED),
      sendMock(
        ReactivateEmployeeMutation,
        sent,
        failure('Invalid input.', {
          code: 'BAD_USER_INPUT',
          fieldErrors: {
            managerId: "Their old manager can't take them back. Choose a new manager.",
          },
        }),
      ),
    ]);
    const dialog = await open('Reactivate');
    confirm(dialog, 'Reactivate');

    const picker = await within(dialog).findByRole('combobox', { name: 'New manager' });
    expect(picker).toHaveAccessibleDescription(
      /Their old manager can't take them back\. Choose a new manager\./,
    );
    await waitFor(() => expect(picker).toHaveFocus());
    expect(sent).toEqual([{ id: ID, managerId: null }]);
  });

  it('shows "already active" as a banner and loads the record again', async () => {
    renderEditor([
      adminEmployeeMock(ID, DEACTIVATED),
      adminEmployeeMock(ID, RECORD),
      sendMock(
        ReactivateEmployeeMutation,
        [],
        failure('This employee is already active.', { code: 'CONFLICT' }),
      ),
    ]);
    const dialog = await open('Reactivate');
    confirm(dialog, 'Reactivate');
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'This employee is already active.',
    );
    // Behind the dialog, the header now shows what's true.
    expect(await screen.findByText('Active')).toBeInTheDocument();
  });
});
