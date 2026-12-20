import { useQuery } from '@apollo/client/react';
import { List, Network } from 'lucide-react';
import { useState } from 'react';
import { matchPath, Outlet, useLocation } from 'react-router';
import { PageHeader } from '../../components/ui/PageHeader';
import { Skeleton } from '../../components/ui/Skeleton';
import { Tabs } from '../../components/ui/Tabs';
import { describeCompany } from './directoryFilter';
import styles from './EmployeesLayout.module.css';
import { EmployeeFilterOptionsQuery } from './queries';

const DIRECTORY_PATH = '/employees';
const ORG_CHART_PATH = '/employees/org';

type View = 'directory' | 'org';

/** Which tab a path belongs to: the org chart's paths, or anything else under Employees. */
function viewOf(pathname: string): View {
  return matchPath({ path: ORG_CHART_PATH, end: false }, pathname) ? 'org' : 'directory';
}

/**
 * The Employees page around its two tabs: the header ("Employees" and the company's totals), the
 * Directory / Org chart tabs, and the open tab's view in the outlet. The header and its data stay
 * mounted when switching tabs.
 *
 * Each tab's link returns to that tab's last search string (`?q=…&department=…`), so switching
 * away and back keeps its filters without carrying them into the other tab.
 */
export function EmployeesLayout() {
  const { pathname, search } = useLocation();
  const view = viewOf(pathname);
  // Each tab's last search string, updated during render (React re-renders before showing it),
  // so the links are never a step behind the URL.
  const [searches, setSearches] = useState<Record<View, string>>({ directory: '', org: '' });
  if (searches[view] !== search) setSearches({ ...searches, [view]: search });

  // The same query (and cache entry) as the directory's filters, so it's fetched once.
  const optionsResult = useQuery(EmployeeFilterOptionsQuery);
  const options = optionsResult.data?.employeeFilterOptions;
  // If the counts can't be had, the header goes without them; the list shows its own state.
  const optionsFailed = optionsResult.error !== undefined && !options;

  return (
    <div className={styles['employees-layout']}>
      <PageHeader
        title="Employees"
        description={
          options ? (
            describeCompany(options)
          ) : optionsFailed ? undefined : (
            <Skeleton width={220} height={14} className={styles['employees-layout__description']} />
          )
        }
      />
      <Tabs
        label="Employees views"
        items={[
          { label: 'Directory', to: `${DIRECTORY_PATH}${searches.directory}`, icon: List },
          { label: 'Org chart', to: `${ORG_CHART_PATH}${searches.org}`, icon: Network },
        ]}
      />
      <Outlet />
    </div>
  );
}
