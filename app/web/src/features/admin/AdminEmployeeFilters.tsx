import type { RefObject } from 'react';
import { SearchField } from '../../components/ui/SearchField';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { Select, type SelectOption } from '../../components/ui/Select';
import {
  STATUS_OPTIONS,
  statusOptionLabel,
  type AdminDepartment,
  type StatusCounts,
} from './adminEmployeeList';
import styles from './AdminEmployeeFilters.module.css';
import type { AdminEmployeeParamsState } from './useAdminEmployeeParams';

type AdminEmployeeFiltersProps = {
  params: AdminEmployeeParamsState;
  /** Every department, once loaded; the select is empty until then. */
  departments: readonly AdminDepartment[] | undefined;
  /** Matches per status, for the switch's counts; plain labels until loaded. */
  statusCounts: StatusCounts | undefined;
  /** The search box, for focus after Clear filters. */
  searchRef: RefObject<HTMLInputElement | null>;
};

/**
 * The admin list's search box, Active / Deactivated / All switch (with counts) and department
 * select. Everything reads from and writes to the URL through `params`.
 */
export function AdminEmployeeFilters({
  params,
  departments,
  statusCounts,
  searchRef,
}: AdminEmployeeFiltersProps) {
  const departmentOptions: SelectOption[] =
    departments?.map((department) => ({ value: department.slug, label: department.name })) ?? [];
  const department =
    params.department !== undefined && departmentOptions.some((o) => o.value === params.department)
      ? params.department
      : '';

  return (
    <div className={styles['admin-employee-filters']}>
      <SearchField
        ref={searchRef}
        label="Search employees"
        placeholder="Search by name, email or title"
        value={params.q ?? ''}
        onChange={params.setSearch}
        className={styles['admin-employee-filters__search']}
      />
      <SegmentedControl
        label="Status"
        options={STATUS_OPTIONS.map((option) => ({
          value: option.value,
          label: statusOptionLabel(option.value, option.label, statusCounts),
        }))}
        value={params.status}
        onChange={params.setStatus}
      />
      <Select
        label="Department"
        hideLabel
        className={styles['admin-employee-filters__select']}
        placeholder="All departments"
        options={departmentOptions}
        value={department}
        onChange={params.setDepartment}
      />
    </div>
  );
}
