import type { OperationVariables, TypedDocumentNode } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import { useState, type ReactNode } from 'react';
import { useDebouncedValue } from '../../lib/useDebouncedValue';
import { Combobox } from '../ui/Combobox';
import { EmployeeOption, type EmployeeOptionData } from './EmployeeOption';

/** How long typing has to pause before the list is searched again. */
export const PICKER_DEBOUNCE_MS = 250;

/** Variables every picker query takes: the text to search for, or null for its first page. */
type SearchVariables = { search?: string | null };

type EmployeePickerProps<TData, TVariables extends SearchVariables & OperationVariables> = {
  label: string;
  value: EmployeeOptionData | null;
  onChange: (value: EmployeeOptionData | null) => void;
  /** The query listing employees matching `search` (e.g. Admin's `managerCandidates`). */
  query: TypedDocumentNode<TData, TVariables>;
  /** Its other variables, e.g. `{ forEmployeeId }`. */
  variables?: Omit<TVariables, 'search'>;
  /** The employees in the query's result. */
  selectOptions: (data: TData) => readonly EmployeeOptionData[];
  hint?: ReactNode;
  /** A problem with the value, e.g. "Choose a manager". */
  error?: string;
  emptyText?: string;
  disabled?: boolean;
  placeholder?: string;
  /** The input's ID, e.g. so a form can focus it when it has a problem. */
  id?: string;
  className?: string;
};

/**
 * A {@link Combobox} of employees, each shown with their avatar, name, job title and department.
 * It searches with the `query` it's given, once typing pauses (an emptied box at once, back to
 * the query's first page), so it isn't tied to one list: in Admin it lists manager candidates.
 */
export function EmployeePicker<TData, TVariables extends SearchVariables & OperationVariables>({
  label,
  value,
  onChange,
  query,
  variables,
  selectOptions,
  hint,
  error,
  emptyText = 'No matching managers',
  disabled,
  placeholder,
  id,
  className,
}: EmployeePickerProps<TData, TVariables>) {
  const [text, setText] = useState('');
  const search = useDebouncedValue(text.trim(), PICKER_DEBOUNCE_MS, {
    immediate: (value) => value === '',
  });
  const result = useQuery(query, {
    variables: { ...variables, search: search || null } as unknown as TVariables,
  });
  // The last results stay listed while the next search loads, so the list doesn't flicker.
  const data = result.data ?? result.previousData;
  const options = data ? selectOptions(data) : [];

  return (
    <Combobox
      label={label}
      value={value}
      onChange={onChange}
      onInputChange={setText}
      options={options}
      getOptionKey={(employee) => employee.id}
      getOptionLabel={(employee) => employee.displayName}
      renderOption={(employee) => <EmployeeOption employee={employee} />}
      loading={result.loading}
      error={error}
      listError={result.error ? "Couldn't load the list." : undefined}
      hint={hint}
      emptyText={emptyText}
      disabled={disabled}
      placeholder={placeholder}
      id={id}
      className={className}
    />
  );
}
