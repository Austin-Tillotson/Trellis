import { DepartmentLabel } from '../../components/employee/DepartmentLabel';
import { PersonSummary } from '../../components/employee/PersonSummary';
import table from '../../components/ui/DataTable.module.css';
import { Pill } from '../../components/ui/Pill';
import { Tag } from '../../components/ui/Tag';
import type { AdminEmployeeRowFieldsFragment } from '../../gql/graphql';
import { classNames } from '../../lib/classNames';
import { useRowLink } from '../../lib/useRowLink';
import { ROLE_DISPLAY } from '../viewer/roles';
import { statusLabel } from './adminEmployeeList';
import styles from './AdminEmployeeTable.module.css';

type AdminEmployeeRowProps = {
  employee: AdminEmployeeRowFieldsFragment;
  /** Their record's page. */
  to: string;
};

/**
 * One employee in the admin table: name and email (with "Demo account" for login accounts), job
 * title, department, manager, role and status. The name is the row's real link; a plain click
 * elsewhere on the row follows it too (see useRowLink).
 */
export function AdminEmployeeRow({ employee, to }: AdminEmployeeRowProps) {
  const handleClick = useRowLink(to);
  const { employee: person, manager } = employee;
  const role = ROLE_DISPLAY[employee.role];
  const cell = (...modifiers: (string | false | undefined)[]) =>
    classNames(table['data-table__cell'], ...modifiers);
  return (
    <tr
      className={classNames(table['data-table__row'], styles['admin-employee-table__row'])}
      onClick={handleClick}
    >
      <td className={cell(styles['admin-employee-table__name'])}>
        <PersonSummary
          person={{
            displayName: person.displayName,
            initials: person.initials,
            avatarColor: person.avatarColor,
          }}
          to={to}
          size="sm"
          nameAddon={employee.hasLogin && <Tag>Demo account</Tag>}
        >
          <span className={styles['admin-employee-table__email']}>{employee.email}</span>
        </PersonSummary>
      </td>
      <td className={cell(table['data-table__cell--muted'], styles['admin-employee-table__title'])}>
        {person.jobTitle}
      </td>
      <td className={cell(styles['admin-employee-table__department'])}>
        <DepartmentLabel name={person.department.name} color={person.department.color} />
      </td>
      <td className={cell(table['data-table__cell--muted'], table['data-table__cell--hide-md'])}>
        {manager?.displayName ?? (
          <>
            <span aria-hidden="true">—</span>
            <span className="visually-hidden">No manager</span>
          </>
        )}
      </td>
      <td className={cell(table['data-table__cell--hide-md'])}>
        <Pill tone={role.tone}>{role.label}</Pill>
      </td>
      <td className={cell(styles['admin-employee-table__status'])}>
        <Pill tone={employee.status === 'ACTIVE' ? 'success' : 'neutral'}>
          {statusLabel(employee.status, employee.deactivatedAt)}
        </Pill>
      </td>
    </tr>
  );
}
