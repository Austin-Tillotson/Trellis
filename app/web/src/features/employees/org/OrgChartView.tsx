import { useQuery } from '@apollo/client/react';
import { Network } from 'lucide-react';
import { useMemo } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ErrorState } from '../../../components/ui/ErrorState';
import { useViewer } from '../../viewer/useViewer';
import { OrgChartCanvas } from './OrgChartCanvas';
import { OrgTree } from './OrgTree';
import { buildOrgTree, type OrgTree as OrgTreeData } from './orgTreeModel';
import { OrgTreeSkeleton } from './OrgTreeSkeleton';
import { OrgChartQuery, type OrgChartPerson } from './queries';
import { useOrgExpansion } from './useOrgExpansion';

/**
 * The Org chart tab, at `/employees/org` and `/employees/org/:employeeId`: loads everyone once,
 * builds the tree, and shows it once the viewer is known too (their reporting line starts open).
 * The selected person lives in the path, like the directory's open profile, so it's shareable
 * and Back works.
 */
export function OrgChartView() {
  const { data, error, loading, refetch } = useQuery(OrgChartQuery);
  const viewer = useViewer();
  const tree = useMemo(() => (data ? buildOrgTree(data.orgChart) : undefined), [data]);

  if (!tree && error) {
    return (
      <ErrorState
        title="Couldn't load the org chart"
        onRetry={() => void refetch().catch(() => undefined)}
        retrying={loading}
      />
    );
  }
  if (!tree || viewer.loading) {
    return (
      <OrgChartCanvas busy>
        <OrgTreeSkeleton />
      </OrgChartCanvas>
    );
  }
  if (tree.roots.length === 0) {
    return <EmptyState icon={Network} title="No one is in the org chart yet" />;
  }
  return <OrgChart tree={tree} viewerId={viewer.viewer?.id} />;
}

type OrgChartProps = {
  tree: OrgTreeData<OrgChartPerson>;
  viewerId: string | undefined;
};

/** The loaded chart: expansion state, selection from the URL, and the tree on its canvas. */
function OrgChart({ tree, viewerId }: OrgChartProps) {
  const { employeeId } = useParams();
  const { search } = useLocation();
  const navigate = useNavigate();
  const expansion = useOrgExpansion(tree, viewerId, employeeId);

  /** Selects a person: their path, keeping the search (`?department`), as a Back step. */
  function select(id: string) {
    if (id !== employeeId) void navigate(`/employees/org/${id}${search}`);
  }

  return (
    <OrgChartCanvas>
      <OrgTree
        tree={tree}
        expansion={expansion}
        viewerId={viewerId}
        selectedId={employeeId}
        onSelect={select}
      />
    </OrgChartCanvas>
  );
}
