import { ApolloLink } from '@apollo/client';
import { MockLink } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '../../test/a11y';
import { graphql } from '../../gql';
import type { EmployeeOptionData } from './EmployeeOption';
import { EmployeePicker } from './EmployeePicker';

/** A picker query as the app's are shaped: a search, plus another variable to pass through. */
const PickerTestQuery = graphql(`
  query PickerTest($search: String, $forEmployeeId: ID) {
    managerCandidates(search: $search, forEmployeeId: $forEmployeeId) {
      id
      displayName
      initials
      avatarColor
      jobTitle
      department {
        id
        name
        color
      }
    }
  }
`);

function person(id: string, displayName: string, jobTitle: string) {
  return {
    __typename: 'Employee',
    id,
    displayName,
    initials: displayName
      .split(' ')
      .map((part) => part[0])
      .join(''),
    avatarColor: '#7c83ff',
    jobTitle,
    department: { __typename: 'Department', id: 'd-eng', name: 'Engineering', color: '#7c83ff' },
  } as const;
}

const RAVI = person('e-ravi', 'Ravi Kumar', 'Engineering Manager');
const HANNAH = person('e-hannah', 'Hannah Schultz', 'Engineering Manager');
const MARCUS = person('e-marcus', 'Marcus Lee', 'VP of Engineering');

function candidatesMock(
  search: string | null,
  rows: readonly ReturnType<typeof person>[],
): MockLink.MockedResponse {
  return {
    request: { query: PickerTestQuery, variables: { search, forEmployeeId: 'e-tom' } },
    result: { data: { managerCandidates: rows } },
  };
}

/** A picker holding its value, recording every request's variables. */
function renderPicker(mocks: MockLink.MockedResponse[], initial: EmployeeOptionData | null = null) {
  const requests: Record<string, unknown>[] = [];
  const recorder = new ApolloLink((operation, forward) => {
    requests.push(operation.variables);
    return forward(operation);
  });
  function Picker() {
    const [value, setValue] = useState<EmployeeOptionData | null>(initial);
    return (
      <EmployeePicker
        label="Manager"
        value={value}
        onChange={setValue}
        query={PickerTestQuery}
        variables={{ forEmployeeId: 'e-tom' }}
        selectOptions={(data) => data.managerCandidates}
      />
    );
  }
  render(
    <MockedProvider link={ApolloLink.from([recorder, new MockLink(mocks)])}>
      <Picker />
    </MockedProvider>,
  );
  return { requests };
}

const input = () => screen.getByRole('combobox', { name: 'Manager' });
const optionNames = () =>
  screen
    .getAllByRole('option')
    .map((option) => option.querySelector('[class*="employee-option__name"]')?.textContent);

describe('EmployeePicker', () => {
  it('lists the first page on opening, each with avatar, name, job title and department', async () => {
    renderPicker([candidatesMock(null, [RAVI, HANNAH])]);
    fireEvent.click(input());
    const option = await screen.findByRole('option', { name: /Ravi Kumar/ });
    expect(option).toHaveTextContent('Ravi KumarEngineering Manager·Engineering');
    expect(within(option).getByText('RK')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByRole('status')).toHaveTextContent('2 results');
  });

  it('passes the axe checks with the list open', async () => {
    renderPicker([candidatesMock(null, [RAVI, HANNAH])]);
    fireEvent.click(input());
    await screen.findByRole('option', { name: /Ravi Kumar/ });
    await expectNoA11yViolations();
  });

  it('searches once typing pauses, with the other variables, not on every letter', async () => {
    const { requests } = renderPicker([
      candidatesMock(null, [RAVI, HANNAH, MARCUS]),
      candidatesMock('ma', [MARCUS]),
    ]);
    fireEvent.click(input());
    await screen.findByRole('option', { name: /Hannah Schultz/ });
    fireEvent.change(input(), { target: { value: 'm' } });
    fireEvent.change(input(), { target: { value: 'ma ' } });
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(1));
    expect(optionNames()).toEqual(['Marcus Lee']);
    expect(requests).toEqual([
      { search: null, forEmployeeId: 'e-tom' },
      { search: 'ma', forEmployeeId: 'e-tom' },
    ]);
  });

  it('picks with the keyboard, showing the name, and clears with the button', async () => {
    renderPicker([candidatesMock(null, [RAVI, HANNAH])]);
    fireEvent.keyDown(input(), { key: 'ArrowDown' });
    await screen.findByRole('option', { name: /Ravi Kumar/ });
    fireEvent.keyDown(input(), { key: 'ArrowDown' });
    fireEvent.keyDown(input(), { key: 'Enter' });
    expect(input()).toHaveValue('Hannah Schultz');
    fireEvent.click(screen.getByRole('button', { name: 'Clear manager' }));
    expect(input()).toHaveValue('');
  });

  it('says "No matching managers" when the search finds nobody', async () => {
    renderPicker([candidatesMock(null, [RAVI]), candidatesMock('zz', [])]);
    fireEvent.click(input());
    await screen.findByRole('option', { name: /Ravi Kumar/ });
    fireEvent.change(input(), { target: { value: 'zz' } });
    expect(await screen.findByText('No matching managers')).toBeInTheDocument();
    expect(screen.queryAllByRole('option')).toEqual([]);
  });

  it('says when the list could not be loaded', async () => {
    renderPicker([
      { ...candidatesMock(null, []), result: undefined, error: new Error('Network down') },
    ]);
    fireEvent.click(input());
    // In the list, in the options' place, and read out by the live region.
    expect(
      await within(input().parentElement!).findByText("Couldn't load the list."),
    ).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent("Couldn't load the list.");
  });
});
