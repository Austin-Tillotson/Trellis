import { InMemoryCache } from '@apollo/client';
import type { MockLink } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../test/a11y';
import type { EmployeeInput } from '../../gql/graphql';
import {
  adminEmployeeMock,
  adminFormOptionsMock,
  adminRecord,
  JORDAN_OPTION,
} from '../../test/admin';
import { ENGINEERING } from '../../test/employees';
import { EmployeeEditorPage } from './EmployeeEditorPage';
import { CreateEmployeeMutation, ManagerCandidatesQuery, UpdateEmployeeMutation } from './queries';

const RECORD = adminRecord(1);
const ID = RECORD.id;
const NEW = adminRecord(2, {
  employee: { firstName: 'Ada', lastName: 'Okafor', displayName: 'Ada Okafor' },
});

/** The manager picker's list, for any search. */
const candidatesMock: MockLink.MockedResponse = {
  request: { query: ManagerCandidatesQuery, variables: () => true },
  maxUsageCount: Number.POSITIVE_INFINITY,
  result: { data: { managerCandidates: [JORDAN_OPTION] } },
};

/** A save that answers with `result`, recording each request's variables. */
function saveMock(
  query: typeof CreateEmployeeMutation | typeof UpdateEmployeeMutation,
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

/** Renders the editor at `url`, or at the last of several history entries. */
function renderAt(
  url: string | string[],
  mocks: MockLink.MockedResponse[],
  cache = new InMemoryCache(),
) {
  const entries = typeof url === 'string' ? [url] : url;
  const router = createMemoryRouter(
    [
      { path: '/admin/employees', element: <h1>Employee list</h1> },
      {
        element: <EmployeeEditorPage />,
        children: [{ path: '/admin/employees/new' }, { path: '/admin/employees/:employeeId' }],
      },
      { path: '/employees/:employeeId', element: <h1>Profile</h1> },
    ],
    { initialEntries: entries, initialIndex: entries.length - 1 },
  );
  render(
    <MockedProvider mocks={[adminFormOptionsMock(), candidatesMock, ...mocks]} cache={cache}>
      <RouterProvider router={router} />
    </MockedProvider>,
  );
  return router;
}

const field = (name: string) => screen.getByLabelText(name, { selector: 'input, select' });
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });

/** Fills "Add employee" with a valid person: Ada Okafor, under Jordan. */
async function fillAda() {
  await screen.findByRole('heading', { name: 'Add employee' });
  type('First name', ' Ada ');
  type('Last name', 'Okafor');
  type('Job title', 'Software Engineer');
  fireEvent.change(field('Department'), { target: { value: ENGINEERING.id } });
  await pickJordan();
  fireEvent.change(screen.getByRole('combobox', { name: 'Location' }), {
    target: { value: 'Denver' },
  });
  type('Work email', 'Ada.Okafor@trellis.dev');
}

async function pickJordan() {
  const picker = screen.getByRole('combobox', { name: 'Manager' });
  fireEvent.click(picker);
  await screen.findByRole('option', { name: /Jordan Reyes/ });
  fireEvent.keyDown(picker, { key: 'ArrowDown' });
  fireEvent.keyDown(picker, { key: 'Enter' });
  expect(picker).toHaveValue('Jordan Reyes');
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-19T17:00:00Z'));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Add employee', () => {
  it('starts as an employee hired today, with a back link that keeps the filters', async () => {
    renderAt('/admin/employees/new?status=all', []);
    // No demo notice while the form loads: there's nothing to change yet.
    expect(
      screen.queryByText('Changes here are visible to every visitor and reset every night.'),
    ).not.toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Add employee' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Changes here are visible to every visitor and reset every night.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Employees' })).toHaveAttribute(
      'href',
      '/admin/employees?status=all',
    );
    expect(screen.getByRole('radio', { name: 'Employee' })).toBeChecked();
    expect(field('Hire date')).toHaveValue('2026-12-19');
    expect(field('Department')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Add employee' })).toBeEnabled();
    expect(screen.queryByRole('link', { name: 'View profile' })).not.toBeInTheDocument();
  });

  it('passes the axe checks on a new, empty form', async () => {
    renderAt('/admin/employees/new', []);
    await screen.findByRole('heading', { level: 1, name: 'Add employee' });
    await expectNoA11yViolations();
  });

  it('offers the locations in use as the location is typed', async () => {
    renderAt('/admin/employees/new', []);
    await screen.findByRole('heading', { name: 'Add employee' });
    const location = screen.getByRole('combobox', { name: 'Location' });
    fireEvent.change(location, { target: { value: 're' } });
    const list = screen.getByRole('listbox', { name: 'Suggestions' });
    expect(
      within(list)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Remote']);
    fireEvent.keyDown(location, { key: 'ArrowDown' });
    fireEvent.keyDown(location, { key: 'Enter' });
    expect(location).toHaveValue('Remote');
  });

  it('sends nothing with problems: shows each under its field and focuses the first', async () => {
    const sent: Record<string, unknown>[] = [];
    renderAt('/admin/employees/new', [saveMock(CreateEmployeeMutation, sent, { data: null })]);
    fireEvent.click(await screen.findByRole('button', { name: 'Add employee' }));
    expect(field('First name')).toHaveFocus();
    expect(field('First name')).toHaveAccessibleDescription(/Add a first name\./);
    expect(screen.getByText('Choose a department.')).toBeInTheDocument();
    expect(screen.getByText('Choose a manager.')).toBeInTheDocument();
    expect(screen.getByText('Add a work email.')).toBeInTheDocument();
    expect(sent).toEqual([]);
  });

  it('adds someone, then opens their page saying so, with nothing left unsaved', async () => {
    const sent: Record<string, unknown>[] = [];
    const router = renderAt('/admin/employees/new?q=ok', [
      saveMock(CreateEmployeeMutation, sent, { data: { createEmployee: NEW } }),
    ]);
    await fillAda();
    const save = screen.getByRole('button', { name: 'Add employee' });
    const form = screen.getByRole('form', { name: 'New employee' });
    const status = save.parentElement!.querySelector('[role="status"]')!;
    // Every element the form ever mounts, to tell whether it mounted again.
    const mounted = new Set<Element>();
    const watcher = new MutationObserver(() => {
      for (const element of document.querySelectorAll('form')) mounted.add(element);
    });
    watcher.observe(document.body, { childList: true, subtree: true });
    save.focus();
    fireEvent.click(save);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Ada Okafor' }),
    ).toBeInTheDocument();
    watcher.disconnect();
    expect(router.state.location.pathname).toBe(`/admin/employees/${NEW.id}`);
    expect(router.state.location.search).toBe('?q=ok');
    // The same form carries on: never mounted again, focus still on its save button, and the
    // message added to the status region that was already there, so it's read out.
    expect([...mounted]).toEqual([form]);
    expect(screen.getByRole('button', { name: 'Save changes' })).toBe(save);
    expect(save).toHaveFocus();
    expect(status).toHaveTextContent('Employee added');
    expect(status).toBeInTheDocument();
    expect(sent).toEqual([
      {
        input: {
          firstName: 'Ada',
          lastName: 'Okafor',
          preferredName: null,
          pronouns: null,
          email: 'Ada.Okafor@trellis.dev',
          jobTitle: 'Software Engineer',
          role: 'EMPLOYEE',
          departmentId: ENGINEERING.id,
          managerId: JORDAN_OPTION.id,
          location: 'Denver',
          hireDate: '2026-12-19',
          phone: null,
        } satisfies EmployeeInput,
      },
    ]);
    // Saved, so leaving doesn't ask.
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByRole('heading', { name: 'Employee list' })).toBeInTheDocument();
  });

  it('replaces "Add employee" in the history, so Back goes to the list, not a filled form', async () => {
    const sent: Record<string, unknown>[] = [];
    const router = renderAt(
      ['/admin/employees?q=ok', '/admin/employees/new?q=ok'],
      [saveMock(CreateEmployeeMutation, sent, { data: { createEmployee: NEW } })],
    );
    await fillAda();
    fireEvent.click(screen.getByRole('button', { name: 'Add employee' }));
    await screen.findByRole('heading', { level: 1, name: 'Ada Okafor' });

    await act(() => router.navigate(-1));
    expect(await screen.findByRole('heading', { name: 'Employee list' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/admin/employees');
    expect(router.state.location.search).toBe('?q=ok');
    expect(screen.queryByRole('button', { name: 'Add employee' })).not.toBeInTheDocument();
    expect(sent).toHaveLength(1);
  });
});

describe('Edit employee', () => {
  it("shows the person's record, status and a link to their profile", async () => {
    renderAt(`/admin/employees/${ID}`, [adminEmployeeMock(ID, RECORD)]);
    const h1 = await screen.findByRole('heading', { level: 1, name: 'Person 1' });
    // The demo notice: after the h1, before the form's first field.
    const notice = screen.getByText(
      'Changes here are visible to every visitor and reset every night.',
    );
    expect(h1.compareDocumentPosition(notice) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(
      notice.compareDocumentPosition(field('First name')) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByText('Active')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View profile' })).toHaveAttribute(
      'href',
      `/employees/${ID}`,
    );
    expect(field('First name')).toHaveValue('Person');
    expect(field('Department')).toHaveValue(ENGINEERING.id);
    expect(screen.getByRole('combobox', { name: 'Manager' })).toHaveValue('Jordan Reyes');
    expect(field('Work email')).toHaveValue('person1@trellis.dev');
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled();
  });

  it('passes the axe checks on an existing record', async () => {
    renderAt(`/admin/employees/${ID}`, [adminEmployeeMock(ID, RECORD)]);
    await screen.findByRole('heading', { level: 1, name: 'Person 1' });
    await expectNoA11yViolations();
  });

  it('saves every field and says so, staying on the page', async () => {
    const sent: Record<string, unknown>[] = [];
    const saved = adminRecord(1, {
      employee: { jobTitle: 'Staff Engineer' },
    });
    renderAt(`/admin/employees/${ID}`, [
      adminEmployeeMock(ID, RECORD),
      saveMock(UpdateEmployeeMutation, sent, { data: { updateEmployee: saved } }),
    ]);
    await screen.findByRole('heading', { name: 'Person 1' });
    type('Job title', 'Staff Engineer');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Changes saved')).toHaveAttribute('role', 'status');
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      id: ID,
      input: {
        jobTitle: 'Staff Engineer',
        managerId: JORDAN_OPTION.id,
        email: 'person1@trellis.dev',
      },
    });
    // The next edit clears the message.
    type('Job title', 'Principal Engineer');
    expect(screen.queryByText('Changes saved')).not.toBeInTheDocument();
  });

  it("shows the API's field problems under their fields and focuses the first", async () => {
    renderAt(`/admin/employees/${ID}`, [
      adminEmployeeMock(ID, RECORD),
      saveMock(UpdateEmployeeMutation, [], {
        ...failure('Check the highlighted fields.', {
          code: 'BAD_USER_INPUT',
          fieldErrors: {
            managerId: "Choose an active manager outside this person's team.",
            hireDate: 'They have time off from Feb 2, 2027. Pick a hire date on or before that.',
          },
        }),
      }),
    ]);
    await screen.findByRole('heading', { name: 'Person 1' });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    const picker = screen.getByRole('combobox', { name: 'Manager' });
    await waitFor(() => expect(picker).toHaveFocus());
    expect(picker).toHaveAccessibleDescription(
      /Choose an active manager outside this person's team\./,
    );
    expect(
      screen.getByText('They have time off from Feb 2, 2027. Pick a hire date on or before that.'),
    ).toBeInTheDocument();
  });

  it('shows a conflict as a banner at the top', async () => {
    const message = 'The reporting line changed while you were editing. Reload and try again.';
    renderAt(`/admin/employees/${ID}`, [
      adminEmployeeMock(ID, RECORD),
      saveMock(UpdateEmployeeMutation, [], failure(message, { code: 'CONFLICT' })),
    ]);
    await screen.findByRole('heading', { name: 'Person 1' });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });

  it('shows the not-found page when a save finds the record gone', async () => {
    renderAt(`/admin/employees/${ID}`, [
      adminEmployeeMock(ID, RECORD),
      saveMock(
        UpdateEmployeeMutation,
        [],
        failure("We couldn't find that employee.", { code: 'NOT_FOUND' }),
      ),
    ]);
    await screen.findByRole('heading', { name: 'Person 1' });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: "We couldn't find that employee" }),
    ).toBeInTheDocument();
  });

  it('locks the role and email of a demo account', async () => {
    renderAt(`/admin/employees/${ID}`, [
      adminEmployeeMock(ID, adminRecord(1, { hasLogin: true, canChangeRole: false })),
    ]);
    await screen.findByRole('heading', { name: 'Person 1' });
    expect(screen.getByRole('group', { name: 'Role' })).toBeDisabled();
    expect(screen.getByRole('group', { name: 'Role' })).toHaveAccessibleDescription(
      'Demo accounts keep their role and email.',
    );
    expect(field('Work email')).toBeDisabled();
    expect(field('Work email')).toHaveAccessibleDescription(
      /Demo accounts keep their role and email\./,
    );
  });

  it('locks your own role, saying why', async () => {
    renderAt(`/admin/employees/${ID}`, [
      adminEmployeeMock(
        ID,
        adminRecord(1, { role: 'ADMIN', canChangeRole: false, employee: { isViewer: true } }),
      ),
    ]);
    await screen.findByRole('heading', { name: 'Person 1' });
    expect(screen.getByRole('radio', { name: 'Admin' })).toBeChecked();
    expect(screen.getByRole('group', { name: 'Role' })).toHaveAccessibleDescription(
      "You can't change your own role.",
    );
    expect(field('Work email')).toBeEnabled();
  });

  it('shows the head of the company without a manager, and saves none', async () => {
    const sent: Record<string, unknown>[] = [];
    const head = adminRecord(1, { manager: null });
    renderAt(`/admin/employees/${ID}`, [
      adminEmployeeMock(ID, head),
      saveMock(UpdateEmployeeMutation, sent, { data: { updateEmployee: head } }),
    ]);
    await screen.findByRole('heading', { name: 'Person 1' });
    expect(screen.getByText('Head of the company, no manager')).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Manager' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await screen.findByText('Changes saved');
    expect(sent[0]?.input).toEqual(expect.objectContaining({ managerId: null }));
  });

  it('has no profile link for someone deactivated', async () => {
    renderAt(`/admin/employees/${ID}`, [
      adminEmployeeMock(
        ID,
        adminRecord(1, { status: 'DEACTIVATED', deactivatedAt: '2025-07-22T23:00:00Z' }),
      ),
    ]);
    await screen.findByRole('heading', { name: 'Person 1' });
    expect(screen.getByText('Deactivated Jul 22, 2025')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'View profile' })).not.toBeInTheDocument();
  });

  it('says when the ID matches nobody, with a heading and a link back', async () => {
    renderAt('/admin/employees/nobody?q=ra', [adminEmployeeMock('nobody', null)]);
    expect(
      await screen.findByRole('heading', { level: 1, name: "We couldn't find that employee" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('Changes here are visible to every visitor and reset every night.'),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to employees' })).toHaveAttribute(
      'href',
      '/admin/employees?q=ra',
    );
  });

  it('shows a heading and Try again when the record fails to load', async () => {
    renderAt(`/admin/employees/${ID}`, [
      { ...adminEmployeeMock(ID, null), result: undefined, error: new Error('Network down') },
      adminEmployeeMock(ID, RECORD),
    ]);
    expect(
      await screen.findByRole('heading', { level: 1, name: "Couldn't load this employee" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('Changes here are visible to every visitor and reset every night.'),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Person 1' })).toBeInTheDocument();
  });

  it('keeps the error and Try again when the retry fails too', async () => {
    const failed = () => ({
      ...adminEmployeeMock(ID, null),
      result: undefined,
      error: new Error('Network down'),
    });
    renderAt(`/admin/employees/${ID}`, [failed(), failed(), adminEmployeeMock(ID, RECORD)]);
    await screen.findByRole('heading', { level: 1, name: "Couldn't load this employee" });

    // The failed retry leaves the error page, with Try again ready for another go.
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled());
    expect(
      await screen.findByRole('heading', { level: 1, name: "Couldn't load this employee" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Person 1' })).toBeInTheDocument();
  });
});

describe('Leaving with unsaved changes', () => {
  it('passes the axe checks with the prompt open', async () => {
    renderAt(`/admin/employees/${ID}`, [adminEmployeeMock(ID, RECORD)]);
    await screen.findByRole('heading', { name: 'Person 1' });
    type('Pronouns', 'they/them');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await screen.findByRole('dialog', { name: 'Discard your changes?' });
    await expectNoA11yViolations();
  });

  it('asks first: Keep editing stays, Discard leaves', async () => {
    const router = renderAt(`/admin/employees/${ID}`, [adminEmployeeMock(ID, RECORD)]);
    await screen.findByRole('heading', { name: 'Person 1' });
    type('Pronouns', 'they/them');

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    const dialog = await screen.findByRole('dialog', { name: 'Discard your changes?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(router.state.location.pathname).toBe(`/admin/employees/${ID}`);
    expect(field('Pronouns')).toHaveValue('they/them');

    fireEvent.click(screen.getByRole('link', { name: 'Employees' }));
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Discard' }),
    );
    expect(await screen.findByRole('heading', { name: 'Employee list' })).toBeInTheDocument();
  });

  it("doesn't ask when nothing would change", async () => {
    renderAt(`/admin/employees/${ID}`, [adminEmployeeMock(ID, RECORD)]);
    await screen.findByRole('heading', { name: 'Person 1' });
    // Spaces at the ends are trimmed when saved, so this isn't a change.
    type('First name', 'Person ');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByRole('heading', { name: 'Employee list' })).toBeInTheDocument();
  });
});
