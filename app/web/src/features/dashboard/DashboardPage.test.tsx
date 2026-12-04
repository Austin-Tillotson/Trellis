import type { MockLink } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DashboardPage } from './DashboardPage';
import { DashboardEmployeesQuery } from './queries';

const employees = [
  {
    __typename: 'Employee',
    id: '1',
    displayName: 'Jordan Reyes',
    jobTitle: 'Engineering Manager',
    department: { __typename: 'Department', name: 'Engineering' },
  },
  {
    __typename: 'Employee',
    id: '2',
    displayName: 'Priya Shah',
    jobTitle: 'Head of People',
    department: { __typename: 'Department', name: 'People Ops' },
  },
] as const;

function renderWith(mocks: MockLink.MockedResponse[]) {
  return render(
    <MockedProvider mocks={mocks}>
      <DashboardPage />
    </MockedProvider>,
  );
}

describe('DashboardPage', () => {
  it('shows a loading state, then the employees', async () => {
    renderWith([{ request: { query: DashboardEmployeesQuery }, result: { data: { employees } } }]);

    expect(screen.getByRole('status')).toHaveTextContent('Loading employees');
    expect(await screen.findByText('Jordan Reyes')).toBeInTheDocument();
    expect(screen.getByText('Priya Shah')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('shows an error when the request fails', async () => {
    renderWith([{ request: { query: DashboardEmployeesQuery }, error: new Error('Network down') }]);

    expect(await screen.findByRole('alert')).toHaveTextContent('Network down');
  });
});
