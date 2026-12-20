import { ApolloLink } from '@apollo/client';
import { MockLink } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../test/a11y';
import { createCache } from '../../lib/apollo';
import {
  employeeRow,
  employeesMock,
  filterOptionsMock,
  JORDAN_ID,
  NINA_ID,
  profile,
  profileMock,
} from '../../test/employees';
import { UpdateMyProfileMutation } from './queries';
import { employeesRoutes } from '../../test/employeesRoutes';

const JORDAN_AS_MANAGER = { __typename: 'Employee', id: JORDAN_ID, displayName: 'Jordan Reyes' };
const NINA_ROW = employeeRow(1, {
  id: NINA_ID,
  displayName: 'Nina Alvarez',
  manager: JORDAN_AS_MANAGER,
});
const ME = profile({ isViewer: true });
// Built first, as the fragment's type has no `__typename` (see test/employees.ts).
const SAVED_SKILLS = [
  { __typename: 'Skill', id: 'graphql', name: 'GraphQL' },
  { __typename: 'Skill', id: 'go', name: 'Go' },
];

/** A mock answering the save of `input` with Nina's profile after `changes`. */
function saveMock(
  input: Record<string, unknown>,
  changes: Parameters<typeof profile>[0],
): MockLink.MockedResponse {
  const preferredFirstName = changes?.preferredName ?? 'Nina';
  const saved = { ...profile({ isViewer: true, ...changes }), preferredFirstName };
  return {
    request: { query: UpdateMyProfileMutation, variables: { input } },
    result: { data: { updateMyProfile: saved } },
  };
}

/**
 * Nina's own profile open beside the directory, with these extra mocks. Returns the dialog, the
 * Edit profile button, and `requests`: the name of every operation sent, in order.
 */
async function openEditor(mocks: MockLink.MockedResponse[] = []) {
  const router = createMemoryRouter(employeesRoutes, { initialEntries: [`/employees/${NINA_ID}`] });
  const requests: string[] = [];
  const recorder = new ApolloLink((operation, forward) => {
    requests.push(operation.operationName ?? '');
    return forward(operation);
  });
  const allMocks = [
    filterOptionsMock(),
    employeesMock({ rows: [NINA_ROW] }),
    profileMock(NINA_ID, ME),
    ...mocks,
  ];
  render(
    <MockedProvider
      link={ApolloLink.from([recorder, new MockLink(allMocks)])}
      cache={createCache()}
    >
      <RouterProvider router={router} />
    </MockedProvider>,
  );
  const edit = await screen.findByRole('button', { name: 'Edit profile' });
  edit.focus();
  fireEvent.click(edit);
  return { edit, dialog: screen.getByRole('dialog', { name: 'Edit profile' }), requests };
}

/** How many times each operation was sent. */
function countOf(requests: string[], name: string) {
  return requests.filter((request) => request === name).length;
}

function field(dialog: HTMLElement, name: string) {
  return within(dialog).getByRole('textbox', { name });
}

function change(element: HTMLElement, value: string) {
  fireEvent.change(element, { target: { value } });
}

function save(dialog: HTMLElement) {
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
}

afterEach(() => vi.restoreAllMocks());

describe('EditProfileDialog', () => {
  it('opens with the profile’s values, explains what HR manages, and waits for a change', async () => {
    const { dialog } = await openEditor();
    expect(field(dialog, 'Preferred name')).toHaveValue('');
    expect(field(dialog, 'Pronouns')).toHaveValue('she/her');
    expect(within(dialog).getByRole('textbox', { name: 'Phone' })).toHaveValue('(555) 014-2231');
    expect(field(dialog, 'Bio')).toHaveValue('Platform team. Ask me about caching.');
    expect(within(dialog).getByRole('button', { name: 'Remove GraphQL' })).toBeInTheDocument();
    expect(
      within(dialog).getByText('Name, job title, department and manager are managed by HR.'),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText('Demo accounts are shared, and changes reset nightly.'),
    ).toBeInTheDocument();

    const saveButton = within(dialog).getByRole('button', { name: 'Save' });
    expect(saveButton).toBeDisabled();
    change(field(dialog, 'Pronouns'), 'she/they');
    expect(saveButton).toBeEnabled();
    change(field(dialog, 'Pronouns'), 'she/her ');
    expect(saveButton).toBeDisabled();
  });

  it('passes the axe checks while open', async () => {
    await openEditor();
    await expectNoA11yViolations();
  });

  it('saves only what changed, updates the profile and row, and announces it', async () => {
    const { edit, dialog } = await openEditor([
      filterOptionsMock(), // refetched: the skills changed
      employeesMock({ rows: [{ ...NINA_ROW, displayName: 'Nin Alvarez' }] }), // list reloaded
      saveMock(
        { preferredName: 'Nin', skills: ['GraphQL', 'Go'] },
        {
          preferredName: 'Nin',
          displayName: 'Nin Alvarez',
          skills: SAVED_SKILLS,
        },
      ),
    ]);
    change(field(dialog, 'Preferred name'), ' Nin ');
    const skills = within(dialog).getByRole('combobox', { name: 'Skills' });
    change(skills, 'Go');
    fireEvent.keyDown(skills, { key: 'Enter' });
    save(dialog);

    await waitFor(() => expect(dialog).not.toHaveAttribute('open'));
    const panel = screen.getByRole('complementary');
    expect(within(panel).getByRole('heading', { name: 'Nin Alvarez' })).toBeInTheDocument();
    expect(within(panel).getByRole('status')).toHaveTextContent('Profile saved');
    expect(await screen.findByRole('link', { name: 'Nin Alvarez' })).toBeInTheDocument(); // the row, reloaded
    expect(edit).toHaveFocus();
  });

  it('refreshes the filter options and directory lists after saving a new skill', async () => {
    const { dialog, requests } = await openEditor([
      saveMock({ skills: ['GraphQL', 'Rust'] }, {}),
      filterOptionsMock(),
      employeesMock({ rows: [NINA_ROW] }),
    ]);
    expect(countOf(requests, 'EmployeeFilterOptions')).toBe(1);
    expect(countOf(requests, 'Employees')).toBe(1);

    const skills = within(dialog).getByRole('combobox', { name: 'Skills' });
    change(skills, 'Rust');
    fireEvent.keyDown(skills, { key: 'Enter' });
    save(dialog);

    await waitFor(() => expect(countOf(requests, 'EmployeeFilterOptions')).toBe(2));
    await waitFor(() => expect(countOf(requests, 'Employees')).toBe(2));
  });

  it('refetches nothing after saving only a bio', async () => {
    const { dialog, requests } = await openEditor([
      saveMock({ bio: 'Now on the web team.' }, { bio: 'Now on the web team.' }),
    ]);
    change(field(dialog, 'Bio'), 'Now on the web team.');
    save(dialog);

    await waitFor(() => expect(dialog).not.toHaveAttribute('open'));
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    // The viewer query (loaded once, for "Edit in Admin") isn't fetched again.
    expect(requests.filter((name) => name === 'Viewer')).toHaveLength(1);
    expect(requests.filter((name) => name !== 'EmployeeProfile' && name !== 'Viewer')).toEqual([
      'EmployeeFilterOptions',
      'Employees',
      'UpdateMyProfile',
    ]);
  });

  it('shows client-side problems under their fields without saving, focusing the first', async () => {
    const { dialog } = await openEditor();
    const phone = field(dialog, 'Phone');
    change(phone, '555-12');
    save(dialog);

    expect(phone).toHaveAttribute('aria-invalid', 'true');
    expect(phone).toHaveAccessibleDescription(/Phone must have at least 7 digits\./);
    expect(phone).toHaveFocus();
    expect(dialog).toHaveAttribute('open');

    change(phone, '555-1234');
    expect(phone).not.toHaveAttribute('aria-invalid');
  });

  it('shows the API’s fieldErrors under their fields', async () => {
    const { dialog } = await openEditor([
      {
        request: {
          query: UpdateMyProfileMutation,
          variables: { input: { phone: '555 000 0000' } },
        },
        result: {
          errors: [
            {
              message: 'That phone number is reserved.',
              extensions: {
                code: 'BAD_USER_INPUT',
                fieldErrors: { phone: 'That phone number is reserved.' },
              },
            },
          ],
        },
      },
    ]);
    const phone = field(dialog, 'Phone');
    change(phone, '555 000 0000'); // passes the client's checks
    save(dialog);

    await waitFor(() =>
      expect(phone).toHaveAccessibleDescription(/That phone number is reserved\./),
    );
    expect(phone).toHaveFocus();
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows other failures as a banner and stays open', async () => {
    const { dialog } = await openEditor([
      {
        request: { query: UpdateMyProfileMutation, variables: { input: { pronouns: 'they' } } },
        error: new Error('Failed to fetch'),
      },
    ]);
    change(field(dialog, 'Pronouns'), 'they');
    save(dialog);

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      "Couldn't save your profile. Check your connection and try again.",
    );
    expect(field(dialog, 'Pronouns')).toHaveValue('they');
  });

  it('closes on Cancel straight away when nothing changed', async () => {
    const confirm = vi.spyOn(window, 'confirm');
    const { edit, dialog } = await openEditor();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(confirm).not.toHaveBeenCalled();
    expect(dialog).not.toHaveAttribute('open');
    expect(edit).toHaveFocus();
  });

  it('asks before discarding changes, from Cancel or Escape, and starts fresh next time', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const { edit, dialog } = await openEditor();
    change(field(dialog, 'Bio'), 'Half a thought');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(confirm).toHaveBeenCalledWith('Discard changes?');
    expect(dialog).toHaveAttribute('open');

    confirm.mockReturnValue(true);
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    await waitFor(() => expect(dialog).not.toHaveAttribute('open'));

    fireEvent.click(edit);
    expect(field(dialog, 'Bio')).toHaveValue('Platform team. Ask me about caching.');
  });

  it('has no Edit profile on someone else’s profile', async () => {
    const router = createMemoryRouter(employeesRoutes, {
      initialEntries: [`/employees/${NINA_ID}`],
    });
    render(
      <MockedProvider
        mocks={[
          filterOptionsMock(),
          employeesMock({ rows: [NINA_ROW] }),
          profileMock(NINA_ID, profile()),
        ]}
        cache={createCache()}
      >
        <RouterProvider router={router} />
      </MockedProvider>,
    );
    await screen.findByRole('heading', { name: 'Nina Alvarez' });
    expect(screen.queryByRole('button', { name: 'Edit profile' })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Edit profile' })).not.toBeInTheDocument();
  });
});
