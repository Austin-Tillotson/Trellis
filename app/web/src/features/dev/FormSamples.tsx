// Sandbox samples for the form components, with working state so they can be tried out.
import { useState } from 'react';
import { SearchField } from '../../components/ui/SearchField';
import { Select } from '../../components/ui/Select';
import { Tag } from '../../components/ui/Tag';
import { TextField } from '../../components/ui/TextField';
import styles from './UiSandbox.module.css';

const DEPARTMENTS = [
  { value: 'engineering', label: 'Engineering (16)' },
  { value: 'design', label: 'Design (6)' },
  { value: 'product', label: 'Product (7)' },
];

// For the search box's suggestion list: type "an" to see it narrow.
const SUGGESTIONS = [
  'Ana Lima',
  'Carlos Mendes',
  'Daniel Kim',
  'Grace Holloway',
  'Hannah Schulz',
  'Jordan Reyes',
  'Marcus Lee',
  'Nina Alvarez',
  'Ruby Hughes',
  'Sam Chen',
  'Santiago Ruiz',
  'Tanya Brooks',
];

export function FormSamples() {
  const [name, setName] = useState('Sam');
  const [bio, setBio] = useState('Frontend focused. Design systems nerd.');
  const [search, setSearch] = useState('graph');
  const [department, setDepartment] = useState('');
  const [location, setLocation] = useState('');
  const [skills, setSkills] = useState(['React', 'CSS', 'Accessibility']);

  return (
    <>
      <div className={styles['sandbox__grid']}>
        <TextField
          label="Preferred name"
          hint="Shown instead of your first name"
          maxLength={40}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <TextField
          label="Location"
          hint="With suggestions: type, then ↓ and Enter"
          value={location}
          onChange={(event) => setLocation(event.target.value)}
          suggestions={['Austin', 'Chicago', 'Denver', 'New York', 'Remote', 'Seattle']}
          onPick={setLocation}
        />
        <TextField
          label="Phone"
          type="tel"
          defaultValue="555-CALL"
          error="Phone can only contain digits, spaces and + ( ) - ."
        />
        <TextField
          label="Bio"
          multiline
          maxLength={500}
          value={bio}
          onChange={(event) => setBio(event.target.value)}
          className={styles['sandbox__wide']}
        />
      </div>
      <div className={styles['sandbox__row']}>
        <SearchField
          label="Search employees"
          placeholder="Search by name, title or skill"
          value={search}
          onChange={setSearch}
          suggestions={SUGGESTIONS}
          className={styles['sandbox__search']}
        />
        <Select
          label="Department"
          hideLabel
          placeholder="All departments"
          options={DEPARTMENTS}
          value={department}
          onChange={setDepartment}
        />
        <Select
          label="With a visible label"
          options={DEPARTMENTS}
          value="design"
          onChange={() => undefined}
        />
      </div>
      <div className={styles['sandbox__row']}>
        <Select
          label="With a problem"
          placeholder="Choose a department"
          options={DEPARTMENTS}
          value=""
          onChange={() => undefined}
          error="Choose a department."
        />
        <Select
          label="Locked"
          options={DEPARTMENTS}
          value="design"
          onChange={() => undefined}
          hint="Can't be changed here"
          disabled
        />
      </div>
      <div className={styles['sandbox__row']}>
        <Tag>GraphQL</Tag>
        <Tag>Postgres</Tag>
        {skills.map((skill) => (
          <Tag key={skill} onRemove={() => setSkills(skills.filter((s) => s !== skill))}>
            {skill}
          </Tag>
        ))}
        <Tag tone="accent" onRemove={() => undefined}>
          Engineering
        </Tag>
        <Tag tone="accent">Denver</Tag>
        <Tag to="/dev/ui?skill=graphql" linkLabel="Show employees with GraphQL">
          GraphQL
        </Tag>
      </div>
    </>
  );
}
