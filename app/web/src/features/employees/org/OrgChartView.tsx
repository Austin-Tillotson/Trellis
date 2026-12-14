import { useQuery } from '@apollo/client/react';
import { Network } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ErrorState } from '../../../components/ui/ErrorState';
import { useViewer } from '../../viewer/useViewer';
import { parseDirectoryParams } from '../useDirectoryParams';
import { OrgChartCanvas } from './OrgChartCanvas';
import { OrgChartLegend } from './OrgChartLegend';
import { departmentsIn, findByName, openForDepartment } from './orgChartModel';
import { OrgChartToolbar } from './OrgChartToolbar';
import { OrgTree, type OrgTreeHandle } from './OrgTree';
import { buildOrgTree, type OrgTree as OrgTreeData } from './orgTreeModel';
import { OrgTreeSkeleton } from './OrgTreeSkeleton';
import { OrgChartQuery, type OrgChartPerson } from './queries';
import { useCanvasView } from './useCanvasView';
import { useOrgExpansion } from './useOrgExpansion';

/**
 * The Org chart tab, at `/employees/org` and `/employees/org/:employeeId`: loads everyone once,
 * builds the tree, and shows it once the viewer is known too (their reporting line starts open).
 * The selected person lives in the path and the highlighted department in `?department`, like the
 * directory's open profile and filter, so both are shareable and Back works.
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
  if (!tree || !data || viewer.loading) {
    return (
      <OrgChartCanvas busy>
        <OrgTreeSkeleton />
      </OrgChartCanvas>
    );
  }
  if (tree.roots.length === 0) {
    return <EmptyState icon={Network} title="No one is in the org chart yet" />;
  }
  return <OrgChart people={data.orgChart} tree={tree} viewerId={viewer.viewer?.id} />;
}

type OrgChartProps = {
  people: readonly OrgChartPerson[];
  tree: OrgTreeData<OrgChartPerson>;
  viewerId: string | undefined;
};

/**
 * The loaded chart: the toolbar, the tree on its canvas and the legend, with the state they
 * share (open teams, zoom, the selection and the highlighted department).
 */
function OrgChart({ people, tree, viewerId }: OrgChartProps) {
  const { employeeId } = useParams();
  const { search } = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const expansion = useOrgExpansion(tree, viewerId, employeeId);
  const canvasRef = useRef<HTMLDivElement>(null);
  const treeRef = useRef<OrgTreeHandle>(null);
  const view = useCanvasView(canvasRef);

  const departments = useMemo(() => departmentsIn(people), [people]);
  const names = useMemo(() => people.map((person) => person.displayName), [people]);
  // The same slug as the directory's filter; one that isn't in the chart highlights nothing.
  const slug = parseDirectoryParams(searchParams).department;
  const department = departments.some((d) => d.slug === slug) ? slug : undefined;

  // Highlighting a department (from the select, a link, Back or a reload) opens the paths to
  // everyone in it, so they all show. During render, so no frame shows them hidden.
  const [openedFor, setOpenedFor] = useState<string | undefined>(undefined);
  if (department !== openedFor) {
    setOpenedFor(department);
    if (department) expansion.expandMany(openForDepartment(tree, department));
  }

  const viewerInChart = viewerId !== undefined && tree.byId.has(viewerId);

  /** Selects a person: their path, keeping the search (`?department`), as a Back step. */
  function select(id: string) {
    if (id !== employeeId) void navigate(`/employees/org/${id}${search}`);
  }

  function find(name: string): boolean {
    const person = findByName(people, name);
    if (!person) return false;
    expansion.expandPathTo(person.id);
    view.centreOn(person.id);
    treeRef.current?.focusItem(person.id);
    select(person.id);
    return true;
  }

  function highlight(slug: string) {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (slug) next.set('department', slug);
        else next.delete('department');
        return next;
      },
      { preventScrollReset: true },
    );
  }

  function centreOnViewer() {
    if (!viewerId) return;
    expansion.expandPathTo(viewerId);
    view.centreOn(viewerId);
  }

  return (
    <>
      <OrgChartToolbar
        names={names}
        onFind={find}
        departments={departments}
        department={department ?? ''}
        onDepartmentChange={highlight}
        onCenterOnMe={viewerInChart ? centreOnViewer : undefined}
        onExpandAll={expansion.expandAll}
        onCollapseAll={expansion.collapseAll}
        zoom={view.zoom}
        onZoomIn={view.zoomIn}
        onZoomOut={view.zoomOut}
      />
      <OrgChartCanvas
        ref={canvasRef}
        overlays={<OrgChartLegend departments={departments} highlighted={department} />}
      >
        <OrgTree
          ref={treeRef}
          tree={tree}
          expansion={expansion}
          viewerId={viewerId}
          selectedId={employeeId}
          highlightedDepartment={department}
          zoom={view.zoom}
          onSelect={select}
        />
      </OrgChartCanvas>
    </>
  );
}
