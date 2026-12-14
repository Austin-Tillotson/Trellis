import { DepartmentLabel } from '../../../components/employee/DepartmentLabel';
import { classNames } from '../../../lib/classNames';
import type { ChartDepartment } from './orgChartModel';
import styles from './OrgChartLegend.module.css';

type OrgChartLegendProps = {
  /** The departments in the chart, in the order to list them. */
  departments: readonly ChartDepartment[];
  /** The highlighted department's slug, if any: its entry is emphasised. */
  highlighted: string | undefined;
};

/** What each card's colour bar means: one entry per department in the chart. */
export function OrgChartLegend({ departments, highlighted }: OrgChartLegendProps) {
  if (departments.length === 0) return null;
  return (
    <ul className={styles['org-chart-legend']} aria-label="Department colours">
      {departments.map((department) => {
        const active = department.slug === highlighted;
        return (
          <li
            key={department.id}
            className={classNames(
              styles['org-chart-legend__item'],
              active && styles['org-chart-legend__item--active'],
            )}
            aria-current={active || undefined}
          >
            <DepartmentLabel name={department.name} color={department.color} />
          </li>
        );
      })}
    </ul>
  );
}
