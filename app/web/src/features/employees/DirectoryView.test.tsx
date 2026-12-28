import { ApolloLink } from '@apollo/client';
import { MockLink } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '../../test/a11y';
import { createCache } from '../../lib/apollo';
import { companyToday } from '../../lib/dates';
import {
  absenceDates,
  ENGINEERING,
  employeeRow,
  employeeRows,
  employeesMock,
  filterOptionsMock,
} from '../../test/employees';
import { EmployeesQuery } from './queries';
import { PAGE_SIZE } from './useEmployeeDirectory';
import { employeesRoutes } from '../../test/employeesRoutes';

/**
 * The page at `url`, with the app's cache rules (so "Load more" merges pages as in the app).
 * Returns the router and `requests`: the variables of every `employees` request sent, in order.
 */
function renderPage(url: string, mocks: MockLink.MockedResponse[]) {
  const router = createMemoryRouter(employeesRoutes, { initialEntries: [url] });
  const requests: Record<string, unknown>[] = [];
  const recorder = new ApolloLink((operation, forward) => {
    if (operation.operationName === 'Employees') requests.push(operation.variables);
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

describe('Employees page, Directory tab', () => {
  it('shows skeleton rows, then the employees with the header and count', async () => {
    renderPage('/employees', [filterOptionsMock(), employeesMock({ rows: employeeRows(1, 3) })]);

    expect(screen.getByRole('heading', { level: 1, name: 'Employees' })).toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Employees' });
    expect(table).toHaveAttribute('aria-busy', 'true');
    expect(table.querySelectorAll('tbody tr')).toHaveLength(8);

    expect(await screen.findByRole('link', { name: 'Person 1' })).toBeInTheDocument();
    expect(rowNames()).toEqual(['Person 1', 'Person 2', 'Person 3']);
    expect(screen.getByRole('table')).not.toHaveAttribute('aria-busy');
    expect(screen.getByText('20 people across 2 departments')).toBeInTheDocument();
    expect(screen.getByText('3 employees')).toHaveAttribute('aria-live', 'polite');
  });

  it('puts the table in a box that scrolls sideways, so a wide table never widens the page', async () => {
    renderPage('/employees', [filterOptionsMock(), employeesMock({ rows: employeeRows(1, 3) })]);
    await screen.findByRole('link', { name: 'Person 1' });
    expect(screen.getByRole('table', { name: 'Employees' }).parentElement?.className).toMatch(
      /data-table-scroll/,
    );
  });

  it('passes the axe checks with the filters and table loaded', async () => {
    renderPage('/employees', [filterOptionsMock(), employeesMock({ rows: employeeRows(1, 3) })]);
    await screen.findByRole('link', { name: 'Person 1' });
    await expectNoA11yViolations();
  });

  it('shows each column, with a dash for someone without a manager', async () => {
    renderPage('/employees', [
      filterOptionsMock(),
      employeesMock({ rows: [employeeRow(1, { manager: null, location: 'Remote · Austin' })] }),
    ]);
    const link = await screen.findByRole('link', { name: 'Person 1' });
    const row = within(link.closest('tr') as HTMLElement);
    expect(row.getByText('Engineering')).toBeInTheDocument();
    expect(row.getByText('Remote · Austin')).toBeInTheDocument();
    expect(row.getByText('No manager')).toHaveClass('visually-hidden');
  });

  it('shows "Out today" for people out today, in the Status column and under the name', async () => {
    const today = companyToday();
    renderPage('/employees', [
      filterOptionsMock(),
      employeesMock({
        rows: [employeeRow(1, { currentAbsence: absenceDates(today, today) }), employeeRow(2)],
      }),
    ]);
    await screen.findByRole('link', { name: 'Person 1' });
    const headings = screen.getAllByRole('columnheader').map((th) => th.textContent);
    expect(headings).toEqual(['Name', 'Department', 'Location', 'Manager', 'Status']);

    const cells = (name: string) => [
      ...screen.getByRole('link', { name }).closest('tr')!.querySelectorAll('td'),
    ];
    const [nameCell, , , , statusCell] = cells('Person 1');
    // The Status column is hidden below 1100px, where the copy under the name shows instead.
    expect(statusCell).toHaveTextContent('Out today');
    expect(statusCell).toHaveClass(/data-table__cell--hide-md/);
    const underName = within(nameCell!).getByText('Out today');
    expect(underName).toHaveClass(/employee-table__status-under-name/);

    // Nobody else is marked, and nothing says "In office".
    const others = cells('Person 2');
    expect(others[4]).toBeEmptyDOMElement();
    expect(others[0]).not.toHaveTextContent(/Out|Back|office/);
  });

  it('links each row to its profile with the filters kept, and marks the open one', async () => {
    const row = employeeRow(2);
    renderPage(`/employees/${row.id}?q=graph`, [
      filterOptionsMock(),
      employeesMock({ filter: { search: 'graph' }, rows: [employeeRow(1), row] }),
    ]);
    const link = await screen.findByRole('link', { name: 'Person 2' });
    expect(link).toHaveAttribute('href', `/employees/${row.id}?q=graph`);
    expect(link).toHaveAttribute('aria-current', 'true');
    expect(link.closest('tr')?.className).toMatch(/data-table__row--selected/);
    expect(screen.getByRole('link', { name: 'Person 1' })).not.toHaveAttribute('aria-current');
  });

  it('opens a profile from a click anywhere on the row, but not a modified click', async () => {
    const { router } = renderPage('/employees?q=graph', [
      filterOptionsMock(),
      employeesMock({ filter: { search: 'graph' }, rows: [employeeRow(1)] }),
    ]);
    const cell = (await screen.findByText('Jordan Reyes')).closest('td') as HTMLElement;

    fireEvent.click(cell, { ctrlKey: true });
    expect(router.state.location.pathname).toBe('/employees');

    fireEvent.click(cell);
    expect(router.state.location.pathname).toBe(`/employees/${employeeRow(1).id}`);
    expect(router.state.location.search).toBe('?q=graph');
  });

  it('applies a filter from the URL once the options are known, with a removable tag', async () => {
    const { router } = renderPage('/employees?department=engineering', [
      filterOptionsMock(),
      employeesMock({ filter: { departmentIds: [ENGINEERING.id] }, rows: employeeRows(1, 2) }),
      employeesMock({ rows: employeeRows(1, 4) }),
    ]);
    expect(await screen.findByText('2 employees')).toBeInTheDocument();
    const tags = screen.getByRole('list', { name: 'Active filters' });
    expect(screen.getByRole('combobox', { name: 'Department' })).toHaveValue('engineering');

    fireEvent.click(within(tags).getByRole('button', { name: 'Remove Engineering' }));
    expect(router.state.location.search).toBe('');
    expect(await screen.findByText('4 employees')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Active filters' })).not.toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Search employees' })).toHaveFocus();
  });

  it('puts a chosen filter in the URL and loads its results', async () => {
    const { router } = renderPage('/employees', [
      filterOptionsMock(),
      employeesMock({ rows: employeeRows(1, 4) }),
      employeesMock({ filter: { locations: ['Denver'] }, rows: employeeRows(1, 1) }),
    ]);
    await screen.findByText('4 employees');
    // The choices load separately (the mocks answer after a random delay, like a network).
    await screen.findByRole('option', { name: 'Denver (12)' });
    fireEvent.change(screen.getByRole('combobox', { name: 'Location' }), {
      target: { value: 'Denver' },
    });
    expect(router.state.location.search).toBe('?location=Denver');
    expect(await screen.findByText('1 employee')).toBeInTheDocument();
  });

  it('searches once typing pauses', async () => {
    const { router } = renderPage('/employees', [
      filterOptionsMock(),
      employeesMock({ rows: employeeRows(1, 4) }),
      employeesMock({ filter: { search: 'graph' }, rows: [employeeRow(9)] }),
    ]);
    await screen.findByText('4 employees');
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search employees' }), {
      target: { value: 'graph' },
    });
    expect(router.state.location.search).toBe('?q=graph');
    expect(await screen.findByRole('link', { name: 'Person 9' })).toBeInTheDocument();
  });

  it('says when nothing matches, and Clear filters shows everyone again', async () => {
    const { router } = renderPage('/employees?q=zzz', [
      filterOptionsMock(),
      employeesMock({ filter: { search: 'zzz' }, rows: [] }),
      employeesMock({ rows: employeeRows(1, 2) }),
    ]);
    expect(await screen.findByText('No employees match')).toBeInTheDocument();
    expect(screen.getByText('0 employees')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(router.state.location.search).toBe('');
    expect(await screen.findByRole('link', { name: 'Person 1' })).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Search employees' })).toHaveFocus();
  });

  it('shows an error with Retry, which loads again', async () => {
    renderPage('/employees', [
      filterOptionsMock(),
      {
        request: { query: EmployeesQuery, variables: { first: PAGE_SIZE, filter: {} } },
        error: new Error('down'),
      },
      employeesMock({ rows: employeeRows(1, 1) }),
    ]);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("Couldn't load employees");

    fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('link', { name: 'Person 1' })).toBeInTheDocument();
  });

  it('forgets a failed Load more once the filter changes', async () => {
    const first = employeeRows(1, PAGE_SIZE);
    renderPage('/employees', [
      filterOptionsMock(),
      employeesMock({ rows: first, hasNextPage: true, totalCount: 30 }),
      {
        request: {
          query: EmployeesQuery,
          variables: { first: PAGE_SIZE, filter: {}, after: first.at(-1)?.id },
        },
        error: new Error('down'),
      },
      employeesMock({ filter: { locations: ['Denver'] }, rows: employeeRows(1, 2) }),
    ]);
    await screen.findByText('30 employees');
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findByText("Couldn't load more employees.")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();

    // A list that fits on one page: no error from the other list, and nothing to load.
    await screen.findByRole('option', { name: 'Denver (12)' });
    fireEvent.change(screen.getByRole('combobox', { name: 'Location' }), {
      target: { value: 'Denver' },
    });
    expect(await screen.findByText('2 employees')).toBeInTheDocument();
    expect(screen.queryByText("Couldn't load more employees.")).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
  });

  it('applies Clear all at once, without a request for the old search on its own', async () => {
    const { requests } = renderPage('/employees?q=graph&department=engineering', [
      filterOptionsMock(),
      employeesMock({
        filter: { search: 'graph', departmentIds: [ENGINEERING.id] },
        rows: employeeRows(1, 2),
      }),
      employeesMock({ rows: employeeRows(1, 4) }),
    ]);
    await screen.findByText('2 employees');
    expect(requests).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
    // Well inside the 250 ms debounce: the next request is already the unfiltered one.
    await waitFor(() => expect(requests).toHaveLength(2), { timeout: 150 });
    expect(requests[1]).toEqual({ first: PAGE_SIZE, filter: {} });
    expect(await screen.findByText('4 employees')).toBeInTheDocument();
    expect(requests).toHaveLength(2);
  });

  it('appends the next page with Load more, then hides the button', async () => {
    const first = employeeRows(1, PAGE_SIZE);
    const second = employeeRows(PAGE_SIZE + 1, PAGE_SIZE + 5);
    renderPage('/employees', [
      filterOptionsMock(),
      employeesMock({ rows: first, hasNextPage: true, totalCount: 30 }),
      employeesMock({ rows: second, after: first.at(-1)?.id, totalCount: 30 }),
    ]);
    await screen.findByText('30 employees');
    expect(rowNames()).toHaveLength(PAGE_SIZE);

    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(
      await screen.findByRole('link', { name: `Person ${PAGE_SIZE + 5}` }),
    ).toBeInTheDocument();
    const names = rowNames();
    expect(names).toHaveLength(30);
    expect(new Set(names).size).toBe(30);
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
  });
});
