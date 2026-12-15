import { DepartmentLabel } from '../../../components/employee/DepartmentLabel';
import { classNames } from '../../../lib/classNames';
import type { ChartDepartment } from './orgChartModel';
import styles from './OrgChartLegend.module.css';

type OrgChartLegendProps = {
  /** The departments in the chart, in the order to list them. */
  departments: readonly ChartDepartment[];
  /** The highlighted department's slug, if any: its entry is emphasised. */
  highlighted: string | undefined;
  /** The person card is showing in the opposite corner: keep clear of it. */
  besideCard?: boolean;
};

/** What each card's colour bar means: one entry per department in the chart. */
export function OrgChartLegend({
  departments,
  highlighted,
  besideCard = false,
}: OrgChartLegendProps) {
  if (departments.length === 0) return null;
  return (
    <ul
      className={classNames(
        styles['org-chart-legend'],
        besideCard && styles['org-chart-legend--beside-card'],
      )}
      aria-label="Department colours"
    >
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
