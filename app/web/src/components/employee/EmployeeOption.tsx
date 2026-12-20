import { Avatar } from '../ui/Avatar';
import { DepartmentLabel } from './DepartmentLabel';
import styles from './EmployeeOption.module.css';

/** The employee fields an option shows, as the picker's queries return them. */
export type EmployeeOptionData = {
  id: string;
  displayName: string;
  initials: string;
  avatarColor: string;
  jobTitle: string;
  department: { name: string; color: string };
};

/**
 * One employee in a picker's list: avatar, name, then job title and department. The avatar and
 * the swatch are decorative, so a screen reader reads "Ravi Kumar, Engineering Manager,
 * Engineering".
 */
export function EmployeeOption({ employee }: { employee: EmployeeOptionData }) {
  return (
    <span className={styles['employee-option']}>
      <Avatar initials={employee.initials} color={employee.avatarColor} size="sm" />
      <span className={styles['employee-option__text']}>
        <span className={styles['employee-option__name']}>{employee.displayName}</span>
        <span className={styles['employee-option__details']}>
          <span className={styles['employee-option__title']}>{employee.jobTitle}</span>
          <span aria-hidden="true">·</span>
          <DepartmentLabel name={employee.department.name} color={employee.department.color} />
        </span>
      </span>
    </span>
  );
}
