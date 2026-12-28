import { ApolloLink } from '@apollo/client';
import { MockLink } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, useParams } from 'react-router';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '../../test/a11y';
import { createCache } from '../../lib/apollo';
import { adminEmployeesMock, adminFormOptionsMock, adminRow, adminRows } from '../../test/admin';
import { PEOPLE_OPS } from '../../test/employees';
import { AdminEmployeesPage } from './AdminEmployeesPage';
import { PAGE_SIZE } from './useAdminEmployees';

/** Stands in for the record page, so links can be followed. */
function RecordStub() {
  const { employeeId } = useParams();
  return <p>Record {employeeId}</p>;
}

/**
 * The page at `url`, with the app's cache rules (so "Load more" merges pages as in the app).
 * Returns the router and the variables of every `adminEmployees` request, in order.
 */
function renderPage(url: string, mocks: MockLink.MockedResponse[]) {
  const router = createMemoryRouter(
    [
      { path: '/admin/employees', element: <AdminEmployeesPage /> },
      { path: '/admin/employees/new', element: <p>New employee</p> },
      { path: '/admin/employees/:employeeId', element: <RecordStub /> },
    ],
    { initialEntries: [url] },
  );
  const requests: Record<string, unknown>[] = [];
  const recorder = new ApolloLink((operation, forward) => {
    if (operation.operationName === 'AdminEmployees') requests.push(operation.variables);
    return forward(operation);
  });
  render(
    <MockedProvider link={ApolloLink.from([recorder, new MockLink(mocks)])} cache={createCache()}>
      <RouterProvider router={router} />
    </MockedProvider>,
  );
  return { router, requests };
}

/** The names in the table's rows, in order. */
function rowNames(): string[] {
  const body = screen.getByRole('table', { name: 'Employees' }).querySelector('tbody');
  return [...(body?.querySelectorAll('a') ?? [])].map((link) => link.textContent);
}

describe('Admin › Employees page', () => {
  it('shows the header, skeleton rows, then the employees and how many are shown', async () => {
    renderPage('/admin/employees', [
      adminFormOptionsMock(),
      adminEmployeesMock({ rows: adminRows(1, 3), totalCount: 3 }),
    ]);
    expect(screen.getByRole('heading', { level: 1, name: 'Employees' })).toBeInTheDocument();
    expect(screen.getByText('Add, edit and deactivate employee records')).toBeInTheDocument();
    // The demo notice: after the h1, before the filters.
    const notice = screen.getByText(
      'Changes here are visible to every visitor and reset every night.',
    );
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1.compareDocumentPosition(notice) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(
      notice.compareDocumentPosition(screen.getByRole('searchbox')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Add employee' })).toHaveAttribute(
      'href',
      '/admin/employees/new',
    );
    const table = screen.getByRole('table', { name: 'Employees' });
    expect(table).toHaveAttribute('aria-busy', 'true');
    expect(table.querySelectorAll('tbody tr')).toHaveLength(8);

    expect(await screen.findByRole('link', { name: 'Person 1' })).toBeInTheDocument();
    expect(rowNames()).toEqual(['Person 1', 'Person 2', 'Person 3']);
    expect(table).not.toHaveAttribute('aria-busy');
    expect(screen.getByText('Showing 3 of 3')).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByRole('radio', { name: 'Active (3)' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Deactivated (2)' })).not.toBeChecked();
  });

  it('puts the table in a box that scrolls sideways, so a wide table never widens the page', async () => {
    renderPage('/admin/employees', [
      adminFormOptionsMock(),
      adminEmployeesMock({ rows: adminRows(1, 3), totalCount: 3 }),
    ]);
    await screen.findByRole('link', { name: 'Person 1' });
    expect(screen.getByRole('table').parentElement?.className).toMatch(/data-table-scroll/);
  });

  it('passes the axe checks with the filters and table loaded', async () => {
    renderPage('/admin/employees', [
      adminFormOptionsMock(),
      adminEmployeesMock({ rows: adminRows(1, 3), totalCount: 3 }),
    ]);
    await screen.findByRole('link', { name: 'Person 1' });
    await expectNoA11yViolations();
  });

  it('shows each column: email, title, department, manager, role, status and the demo tag', async () => {
    renderPage('/admin/employees?status=all', [
      adminFormOptionsMock(),
      adminEmployeesMock({
        filter: { status: 'ALL' },
        rows: [
          adminRow(1, { hasLogin: true, role: 'ADMIN', manager: null }),
          adminRow(2, {
            role: 'MANAGER',
            status: 'DEACTIVATED',
            deactivatedAt: '2025-07-22T23:00:00Z',
          }),
        ],
      }),
    ]);
    await screen.findByRole('link', { name: 'Person 1' });
    const headings = screen.getAllByRole('columnheader').map((th) => th.textContent);
    expect(headings).toEqual(['Name', 'Job title', 'Department', 'Manager', 'Role', 'Status']);

    const row = (name: string) =>
      within(screen.getByRole('link', { name }).closest('tr') as HTMLElement);
    const first = row('Person 1');
    expect(first.getByText('person1@trellis.dev')).toBeInTheDocument();
    expect(first.getByText('Demo account')).toBeInTheDocument();
    expect(first.getByText('Software Engineer')).toBeInTheDocument();
    expect(first.getByText('Engineering')).toBeInTheDocument();
    expect(first.getByText('No manager')).toHaveClass('visually-hidden');
    expect(first.getByText('Admin')).toBeInTheDocument();
    expect(first.getByText('Active')).toBeInTheDocument();

    const second = row('Person 2');
    expect(second.queryByText('Demo account')).not.toBeInTheDocument();
    expect(second.getByText('Jordan Reyes')).toBeInTheDocument();
    expect(second.getByText('Manager')).toBeInTheDocument();
    expect(second.getByText('Deactivated Jul 22, 2025')).toBeInTheDocument();
  });

  it('links each row to its record, from the name or a click anywhere on the row', async () => {
    const { router } = renderPage('/admin/employees', [
      adminFormOptionsMock(),
      adminEmployeesMock({ rows: adminRows(1, 2) }),
    ]);
    const link = await screen.findByRole('link', { name: 'Person 2' });
    const id = adminRow(2).id;
    expect(link).toHaveAttribute('href', `/admin/employees/${id}`);

    fireEvent.click(within(link.closest('tr') as HTMLElement).getByText('person2@trellis.dev'));
    expect(await screen.findByText(`Record ${id}`)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/admin/employees/${id}`);
  });

  it('switches status, in the URL, and Back undoes it', async () => {
    const { router, requests } = renderPage('/admin/employees', [
      adminFormOptionsMock(),
      adminEmployeesMock({ rows: adminRows(1, 2) }),
      adminEmployeesMock({
        filter: { status: 'DEACTIVATED' },
        rows: [adminRow(9, { status: 'DEACTIVATED', deactivatedAt: '2026-09-03T23:00:00Z' })],
      }),
    ]);
    await screen.findByRole('link', { name: 'Person 1' });

    fireEvent.click(screen.getByRole('radio', { name: /^Deactivated/ }));
    expect(await screen.findByRole('link', { name: 'Person 9' })).toBeInTheDocument();
    expect(router.state.location.search).toBe('?status=deactivated');
    expect(requests.at(-1)).toEqual({ first: PAGE_SIZE, filter: { status: 'DEACTIVATED' } });

    await act(() => router.navigate(-1));
    expect(await screen.findByRole('link', { name: 'Person 1' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /^Active/ })).toBeChecked();
  });

  it('filters by department slug, kept in the URL', async () => {
    const { router } = renderPage('/admin/employees', [
      adminFormOptionsMock(),
      adminEmployeesMock({ rows: adminRows(1, 2) }),
      adminEmployeesMock({
        filter: { status: 'ACTIVE', departmentId: PEOPLE_OPS.id },
        rows: [adminRow(5)],
      }),
    ]);
    await screen.findByRole('link', { name: 'Person 1' });
    // The departments load on their own, maybe after the list.
    await screen.findByRole('option', { name: 'People Ops' });
    fireEvent.change(screen.getByRole('combobox', { name: 'Department' }), {
      target: { value: 'people-ops' },
    });
    expect(await screen.findByRole('link', { name: 'Person 5' })).toBeInTheDocument();
    expect(router.state.location.search).toBe('?department=people-ops');
  });

  it('waits for the departments before querying with one from the URL', async () => {
    const { requests } = renderPage('/admin/employees?department=people-ops', [
      adminFormOptionsMock(),
      adminEmployeesMock({
        filter: { status: 'ACTIVE', departmentId: PEOPLE_OPS.id },
        rows: [adminRow(5)],
      }),
    ]);
    expect(await screen.findByRole('link', { name: 'Person 5' })).toBeInTheDocument();
    expect(requests).toEqual([
      { first: PAGE_SIZE, filter: { status: 'ACTIVE', departmentId: PEOPLE_OPS.id } },
    ]);
    expect(screen.getByRole('combobox', { name: 'Department' })).toHaveValue('people-ops');
  });

  it('searches after a pause in typing, replacing the history entry', async () => {
    const { router, requests } = renderPage('/admin/employees', [
      adminFormOptionsMock(),
      adminEmployeesMock({ rows: adminRows(1, 2) }),
      adminEmployeesMock({ filter: { status: 'ACTIVE', search: 'pe' }, rows: [adminRow(2)] }),
    ]);
    await screen.findByRole('link', { name: 'Person 1' });
    const search = screen.getByRole('searchbox', { name: 'Search employees' });
    fireEvent.change(search, { target: { value: 'p' } });
    fireEvent.change(search, { target: { value: 'pe' } });
    await waitFor(() => expect(rowNames()).toEqual(['Person 2']));
    expect(router.state.location.search).toBe('?q=pe');
    // One request for the first page, one for the search: no request per letter.
    expect(requests).toHaveLength(2);
    expect(router.state.historyAction).toBe('REPLACE');
  });

  it('loads more, 25 at a time, and says how many are shown', async () => {
    const first = adminRows(1, PAGE_SIZE);
    renderPage('/admin/employees', [
      adminFormOptionsMock(),
      adminEmployeesMock({ rows: first, hasNextPage: true, totalCount: 27 }),
      adminEmployeesMock({ after: first.at(-1)!.id, rows: adminRows(26, 27), totalCount: 27 }),
    ]);
    expect(await screen.findByText('Showing 25 of 27')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('Showing 27 of 27')).toBeInTheDocument();
    expect(rowNames()).toHaveLength(27);
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
  });

  it('keeps focus on Load more while pages remain, then moves it to the first new row', async () => {
    const first = adminRows(1, PAGE_SIZE);
    const second = adminRows(PAGE_SIZE + 1, PAGE_SIZE * 2);
    renderPage('/admin/employees', [
      adminFormOptionsMock(),
      adminEmployeesMock({ rows: first, hasNextPage: true, totalCount: 52 }),
      adminEmployeesMock({
        after: first.at(-1)!.id,
        rows: second,
        hasNextPage: true,
        totalCount: 52,
      }),
      adminEmployeesMock({ after: second.at(-1)!.id, rows: adminRows(51, 52), totalCount: 52 }),
    ]);
    const button = await screen.findByRole('button', { name: 'Load more' });
    button.focus();

    fireEvent.click(button);
    expect(await screen.findByText('Showing 50 of 52')).toBeInTheDocument();
    expect(button).toHaveFocus();

    // The last page: the button goes away, and focus goes to the first row it added.
    fireEvent.click(button);
    expect(await screen.findByText('Showing 52 of 52')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Person 51' })).toHaveFocus();
  });

  it('shows "No employees match" with Clear filters, which goes back to the default view', async () => {
    const { router } = renderPage('/admin/employees?q=zz&status=all', [
      adminFormOptionsMock(),
      adminEmployeesMock({ filter: { status: 'ALL', search: 'zz' }, rows: [] }),
      adminEmployeesMock({ rows: adminRows(1, 2) }),
    ]);
    expect(await screen.findByText('No employees match')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(await screen.findByRole('link', { name: 'Person 1' })).toBeInTheDocument();
    expect(router.state.location.search).toBe('');
    expect(screen.getByRole('searchbox', { name: 'Search employees' })).toHaveFocus();
  });

  it('shows an error with Retry, which loads the list', async () => {
    renderPage('/admin/employees', [
      adminFormOptionsMock(),
      { ...adminEmployeesMock({ rows: [] }), result: undefined, error: new Error('Network down') },
      adminEmployeesMock({ rows: adminRows(1, 1) }),
    ]);
    expect(await screen.findByText("Couldn't load employees")).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('link', { name: 'Person 1' })).toBeInTheDocument();
  });
});
