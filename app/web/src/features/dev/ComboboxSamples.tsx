// Sandbox samples for Combobox and EmployeePicker, with working state so they can be tried out.
import { useState } from 'react';
import type { EmployeeOptionData } from '../../components/employee/EmployeeOption';
import { EmployeePicker } from '../../components/employee/EmployeePicker';
import { Combobox } from '../../components/ui/Combobox';
import { matchSuggestions } from '../../components/ui/suggestions';
import { graphql } from '../../gql';
import styles from './UiSandbox.module.css';

const DEPARTMENTS = [
  'Design',
  'Engineering',
  'Executive',
  'Finance',
  'People Ops',
  'Product',
  'Sales',
];

/**
 * People from the directory, for the picker sample: any signed-in person can run it (Admin's
 * manager picker uses `managerCandidates`, which only admins can).
 */
const SandboxPeopleQuery = graphql(`
  query SandboxPeople($search: String) {
    employees(first: 10, filter: { search: $search }) {
      edges {
        node {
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
    }
  }
`);

/** Combobox with a local list (plain, with an error, disabled) and EmployeePicker on the API. */
export function ComboboxSamples() {
  const [department, setDepartment] = useState<string | null>('Engineering');
  const [text, setText] = useState('');
  const [person, setPerson] = useState<EmployeeOptionData | null>(null);
  const departments = text ? matchSuggestions(DEPARTMENTS, text) : DEPARTMENTS;

  return (
    <div className={styles['sandbox__grid']}>
      <Combobox
        label="Department"
        value={department}
        onChange={setDepartment}
        onInputChange={setText}
        options={departments}
        getOptionKey={(name) => name}
        getOptionLabel={(name) => name}
        hint="Local options, filtered as you type"
      />
      <Combobox
        label="Team"
        value={null}
        onChange={() => undefined}
        options={DEPARTMENTS}
        getOptionKey={(name) => name}
        getOptionLabel={(name) => name}
        error="Choose a team"
        placeholder="Search teams"
      />
      <Combobox
        label="Locked"
        value="Sales"
        onChange={() => undefined}
        options={DEPARTMENTS}
        getOptionKey={(name) => name}
        getOptionLabel={(name) => name}
        disabled
      />
      <EmployeePicker
        label="Manager"
        value={person}
        onChange={setPerson}
        query={SandboxPeopleQuery}
        selectOptions={(data) => data.employees.edges.map((edge) => edge.node)}
        emptyText="No matching people"
        placeholder="Search people"
        hint="From the directory (needs a signed-in session)"
      />
    </div>
  );
}
