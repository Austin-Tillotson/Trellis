import type { MockLink } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import {
  adminEmployeeMock,
  adminEmployeesMock,
  adminFormOptionsMock,
  adminRow,
} from '../../test/admin';
import { AdminEmployeeStandInPage } from './AdminEmployeeStandInPage';
import { AdminEmployeesPage } from './AdminEmployeesPage';

const ID = adminRow(1).id;

function renderAt(url: string, mocks: MockLink.MockedResponse[]) {
  const router = createMemoryRouter(
    [
      { path: '/admin/employees', element: <AdminEmployeesPage /> },
      { path: '/admin/employees/new', element: <AdminEmployeeStandInPage /> },
      { path: '/admin/employees/:employeeId', element: <AdminEmployeeStandInPage /> },
    ],
    { initialEntries: [url] },
  );
  render(
    <MockedProvider mocks={mocks}>
      <RouterProvider router={router} />
    </MockedProvider>,
  );
  return router;
}

describe('Employee editor stand-in', () => {
  it('shows "Add employee" and the coming-soon line at /new, with a link back keeping the filters', () => {
    renderAt('/admin/employees/new?status=all', []);
    expect(screen.getByRole('heading', { level: 1, name: 'Add employee' })).toBeInTheDocument();
    expect(screen.getByText('Editing employees is coming soon.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Employees' })).toHaveAttribute(
      'href',
      '/admin/employees?status=all',
    );
  });

  it("shows the person's name and status", async () => {
    renderAt(`/admin/employees/${ID}`, [
      adminEmployeeMock(ID, {
        displayName: 'Rachel Moore',
        status: 'DEACTIVATED',
        deactivatedAt: '2025-07-22T23:00:00Z',
      }),
    ]);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Rachel Moore' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Deactivated Jul 22, 2025')).toBeInTheDocument();
    expect(screen.getByText('Editing employees is coming soon.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Employees' })).toHaveAttribute(
      'href',
      '/admin/employees',
    );
  });

  it('says when the ID matches nobody, with a link back', async () => {
    renderAt('/admin/employees/nobody?q=ra', [adminEmployeeMock('nobody', null)]);
    expect(await screen.findByText("We couldn't find that employee")).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to employees' })).toHaveAttribute(
      'href',
      '/admin/employees?q=ra',
    );
    expect(screen.queryByText('Editing employees is coming soon.')).not.toBeInTheDocument();
  });

  it('shows an error with Retry when the record fails to load', async () => {
    renderAt(`/admin/employees/${ID}`, [
      { ...adminEmployeeMock(ID, null), result: undefined, error: new Error('Network down') },
      adminEmployeeMock(ID, { displayName: 'Person 1' }),
    ]);
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Person 1' })).toBeInTheDocument();
  });

  it('is reached from the list with its filters, and "← Employees" goes back to the same view', async () => {
    const router = renderAt('/admin/employees?status=all', [
      adminFormOptionsMock(),
      adminEmployeesMock({ filter: { status: 'ALL' }, rows: [adminRow(1)] }),
      adminEmployeeMock(ID, { displayName: 'Person 1' }),
      adminEmployeesMock({ filter: { status: 'ALL' }, rows: [adminRow(1)] }),
    ]);
    expect(screen.getByRole('link', { name: 'Add employee' })).toHaveAttribute(
      'href',
      '/admin/employees/new?status=all',
    );
    const name = await screen.findByRole('link', { name: 'Person 1' });
    expect(name).toHaveAttribute('href', `/admin/employees/${ID}?status=all`);

    fireEvent.click(name);
    expect(await screen.findByRole('heading', { level: 1, name: 'Person 1' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Employees' }));
    await act(async () => {});
    expect(router.state.location.pathname).toBe('/admin/employees');
    expect(router.state.location.search).toBe('?status=all');
    expect(await screen.findByRole('radio', { name: /^All/ })).toBeChecked();
  });
});
