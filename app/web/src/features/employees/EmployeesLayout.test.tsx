import { ApolloLink } from '@apollo/client';
import { MockLink } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import { createCache } from '../../lib/apollo';
import { employeeRows, employeesMock, filterOptionsMock, NINA_ID } from '../../test/employees';
import { employeesRoutes } from '../../test/employeesRoutes';
import { orgChartMock } from '../../test/orgChart';
import { viewerMock } from '../../test/viewer';

/**
 * The Employees page at `url`. Returns the router and `operations`: the name of every GraphQL
 * operation sent, in order. The viewer and the org chart are always mocked.
 */
function renderAt(url: string, mocks: MockLink.MockedResponse[] = []) {
  const router = createMemoryRouter(employeesRoutes, { initialEntries: [url] });
  const operations: string[] = [];
  const recorder = new ApolloLink((operation, forward) => {
    operations.push(operation.operationName ?? '');
    return forward(operation);
  });
  render(
    <MockedProvider
      link={ApolloLink.from([recorder, new MockLink([viewerMock(), orgChartMock(), ...mocks])])}
      cache={createCache()}
    >
      <RouterProvider router={router} />
    </MockedProvider>,
  );
  return { router, operations };
}

const tab = (name: 'Directory' | 'Org chart') => screen.getByRole('link', { name });

describe('EmployeesLayout', () => {
  it('switches between the tabs, keeping the header mounted, and Back returns', async () => {
    const { router } = renderAt('/employees', [
      filterOptionsMock(),
      employeesMock({ rows: employeeRows(1, 2) }),
    ]);
    expect(await screen.findByRole('link', { name: 'Person 1' })).toBeInTheDocument();
    const heading = screen.getByRole('heading', { level: 1, name: 'Employees' });
    expect(screen.getByText('20 people across 2 departments')).toBeInTheDocument();
    expect(tab('Directory')).toHaveAttribute('aria-current', 'page');

    fireEvent.click(tab('Org chart'));
    expect(await screen.findByRole('tree', { name: 'Org chart' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/employees/org');
    expect(tab('Org chart')).toHaveAttribute('aria-current', 'page');
    expect(tab('Directory')).not.toHaveAttribute('aria-current');
    expect(screen.queryByRole('table', { name: 'Employees' })).not.toBeInTheDocument();
    // The same element: the header wasn't remounted, and its totals are still there.
    expect(screen.getByRole('heading', { level: 1, name: 'Employees' })).toBe(heading);
    expect(screen.getByText('20 people across 2 departments')).toBeInTheDocument();

    await act(() => router.navigate(-1));
    expect(router.state.location.pathname).toBe('/employees');
    expect(await screen.findByRole('link', { name: 'Person 1' })).toBeInTheDocument();
    expect(tab('Directory')).toHaveAttribute('aria-current', 'page');
  });

  it('drops the header counts, not shimmering for good, when the filter options fail', async () => {
    renderAt('/employees', [
      { ...filterOptionsMock(), result: undefined, error: new Error('Network error') },
      employeesMock({ rows: employeeRows(1, 2) }),
    ]);
    // The directory still loads without the options.
    expect(await screen.findByRole('link', { name: 'Person 1' })).toBeInTheDocument();
    const header = screen.getByRole('heading', { level: 1, name: 'Employees' }).closest('header')!;
    await waitFor(() => expect(header.querySelector('p, [aria-hidden="true"]')).toBeNull());
  });

  it('keeps the Directory tab active with a profile open, and the tabs are plain links', async () => {
    renderAt(`/employees/${NINA_ID}`, [filterOptionsMock()]);
    expect(tab('Directory')).toHaveAttribute('aria-current', 'page');
    // Real links: reachable with Tab and followed with Enter, like any link.
    expect(tab('Directory').tagName).toBe('A');
    expect(tab('Org chart')).toHaveAttribute('href', '/employees/org');
    expect(await screen.findByText('20 people across 2 departments')).toBeInTheDocument();
  });

  it('gives each tab its own last search string, without carrying filters across', async () => {
    const { router } = renderAt('/employees?q=graph', [filterOptionsMock()]);
    expect(tab('Org chart')).toHaveAttribute('href', '/employees/org');

    fireEvent.click(tab('Org chart'));
    expect(await screen.findByRole('tree', { name: 'Org chart' })).toBeInTheDocument();
    expect(router.state.location.search).toBe('');
    expect(tab('Directory')).toHaveAttribute('href', '/employees?q=graph');

    await act(() => router.navigate('/employees/org?department=engineering'));
    expect(tab('Org chart')).toHaveAttribute('href', '/employees/org?department=engineering');
    expect(tab('Directory')).toHaveAttribute('href', '/employees?q=graph');

    fireEvent.click(tab('Directory'));
    expect(router.state.location.pathname).toBe('/employees');
    expect(router.state.location.search).toBe('?q=graph');
    expect(tab('Org chart')).toHaveAttribute('href', '/employees/org?department=engineering');
  });

  it.each(['/employees/org', `/employees/org/${NINA_ID}`])(
    'shows the org chart at %s without loading a profile',
    async (url) => {
      const { operations } = renderAt(url, [filterOptionsMock()]);
      expect(await screen.findByRole('tree', { name: 'Org chart' })).toBeInTheDocument();
      expect(await screen.findByText('20 people across 2 departments')).toBeInTheDocument();
      expect(operations).toEqual(
        expect.arrayContaining(['EmployeeFilterOptions', 'OrgChart', 'Viewer']),
      );
      expect(operations).not.toContain('EmployeeProfile');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    },
  );
});
