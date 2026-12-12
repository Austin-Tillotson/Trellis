import { Network } from 'lucide-react';
import { EmptyState } from '../../../components/ui/EmptyState';

/**
 * The Org chart tab, at `/employees/org` and `/employees/org/:employeeId`. A placeholder for now:
 * step 2.2.5 replaces it with the chart.
 */
export function OrgChartView() {
  return <EmptyState icon={Network} title="The org chart is coming in the next step" />;
}
