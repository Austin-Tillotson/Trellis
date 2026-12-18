import type { MouseEvent } from 'react';
import { useNavigate } from 'react-router';
import { DepartmentLabel } from '../../components/employee/DepartmentLabel';
import { PersonSummary } from '../../components/employee/PersonSummary';
import { AbsencePill } from '../../components/time-off/AbsencePill';
import table from '../../components/ui/DataTable.module.css';
import type { EmployeeRowFieldsFragment } from '../../gql/graphql';
import { classNames } from '../../lib/classNames';
import styles from './EmployeeTable.module.css';

type EmployeeRowProps = {
  employee: EmployeeRowFieldsFragment;
  /** Their profile's URL, with the current filters kept. */
  to: string;
  /** Whether their profile is the one open. */
  selected: boolean;
  /** Today's company date, for "Out until Fri". */
  today: string;
};

/** Elements that do something of their own when clicked, so the row leaves those clicks alone. */
const INTERACTIVE = 'a, button, input, select, textarea, label';

/**
 * One employee in the directory table. The name is the row's real link (keyboard, middle-click
 * and screen readers use it); a plain click anywhere else on the row follows the same link, as
 * long as it isn't on something interactive or the end of selecting text.
 */
export function EmployeeRow({ employee, to, selected, today }: EmployeeRowProps) {
  const navigate = useNavigate();

  function handleClick(event: MouseEvent<HTMLTableRowElement>) {
    const modified = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
    if (event.defaultPrevented || event.button !== 0 || modified) return;
    if (event.target instanceof Element && event.target.closest(INTERACTIVE)) return;
    if (window.getSelection()?.toString()) return;
    void navigate(to);
  }

  const muted = classNames(table['data-table__cell'], table['data-table__cell--muted']);
  const absence = employee.currentAbsence;
  return (
    <tr
      className={classNames(
        table['data-table__row'],
        styles['employee-table__row'],
        selected && table['data-table__row--selected'],
      )}
      onClick={handleClick}
    >
      <td className={table['data-table__cell']}>
        <PersonSummary person={employee} to={to} current={selected} size="sm">
          {absence && (
            <AbsencePill
              absence={absence}
              today={today}
              className={styles['employee-table__status-under-name']}
            />
          )}
        </PersonSummary>
      </td>
      <td className={classNames(table['data-table__cell'], styles['employee-table__department'])}>
        <DepartmentLabel name={employee.department.name} color={employee.department.color} />
      </td>
      <td className={classNames(muted, table['data-table__cell--hide-md'])}>{employee.location}</td>
      <td className={classNames(muted, table['data-table__cell--hide-md'])}>
        {employee.manager?.displayName ?? (
          <>
            <span aria-hidden="true">—</span>
            <span className="visually-hidden">No manager</span>
          </>
        )}
      </td>
      <td className={classNames(table['data-table__cell'], table['data-table__cell--hide-md'])}>
        {absence && <AbsencePill absence={absence} today={today} />}
      </td>
    </tr>
  );
}
