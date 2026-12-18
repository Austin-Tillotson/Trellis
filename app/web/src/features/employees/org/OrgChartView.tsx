import { useQuery } from '@apollo/client/react';
import { Network } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  NavigationType,
  useLocation,
  useNavigate,
  useNavigationType,
  useParams,
  useSearchParams,
} from 'react-router';
import { Drawer } from '../../../components/ui/Drawer';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ErrorState } from '../../../components/ui/ErrorState';
import { companyToday } from '../../../lib/dates';
import { useMediaQuery } from '../../../lib/useMediaQuery';
import { useViewer } from '../../viewer/useViewer';
import { parseDirectoryParams } from '../useDirectoryParams';
import { OrgChartCanvas } from './OrgChartCanvas';
import { OrgChartLegend } from './OrgChartLegend';
import { departmentsIn, findByName, openForDepartment } from './orgChartModel';
import { OrgChartToolbar } from './OrgChartToolbar';
import styles from './OrgChartView.module.css';
import { OrgPersonCard } from './OrgPersonCard';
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
 * The loaded chart: the toolbar, the tree on its canvas, the legend and the selected person's
 * card, with the state they share (open teams, zoom, the selection and the highlighted
 * department).
 *
 * The person card floats over the canvas from 768px and is a drawer from the bottom on phones.
 * Selecting someone keeps focus in the tree (the card follows it in the Tab order); closing the
 * card, or Escape in the tree, clears the selection and puts focus back on their tree card.
 */
function OrgChart({ people, tree, viewerId }: OrgChartProps) {
  const { employeeId } = useParams();
  const { search } = useLocation();
  const navigationType = useNavigationType();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const wide = useMediaQuery('(min-width: 768px)');
  // An unknown or departed person's ID selects nobody (and says so below the toolbar).
  const selected = employeeId === undefined ? undefined : tree.byId.get(employeeId);
  const unknownId = employeeId !== undefined && !selected;
  const expansion = useOrgExpansion(tree, viewerId, selected?.id);
  const canvasRef = useRef<HTMLDivElement>(null);
  const treeRef = useRef<OrgTreeHandle>(null);
  const view = useCanvasView(canvasRef);
  // One company date for the whole chart, so the cards' dots and the person card always agree.
  const today = companyToday();

  // A selection the visitor didn't make in the chart is centred, at once (its path is already
  // open): one in the URL when the chart first shows (a bookmark, or a link from a profile or the
  // dashboard), or one reached with Back or Forward. Clicks and Enter leave the view where it is.
  // `null` until the first render has run.
  const [centredFor, setCentredFor] = useState<string | undefined | null>(null);
  if (selected?.id !== centredFor) {
    const arriving = centredFor === null;
    setCentredFor(selected?.id);
    if (selected && (arriving || navigationType === NavigationType.Pop)) {
      view.centreOn(selected.id, { instant: true });
    }
  }

  // After the card closes, focus goes back to the person's card in the tree. In an effect, so it
  // runs after the drawer has closed (the tree is inert while the drawer is open).
  const returnFocusTo = useRef<string | null>(null);
  useEffect(() => {
    const id = returnFocusTo.current;
    if (selected || !id) return;
    returnFocusTo.current = null;
    treeRef.current?.focusItem(id);
  }, [selected]);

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

  /** Clears the selection, keeping `?department`, and returns focus to their tree card. */
  function clearSelection() {
    if (!selected) return;
    returnFocusTo.current = selected.id;
    void navigate(`/employees/org${search}`);
  }

  /** The card's manager button: selects and centres them, with focus on their tree card. */
  function selectManager(id: string) {
    view.centreOn(id);
    // On phones the drawer stays open (showing the manager) and the tree behind it is inert.
    if (wide) treeRef.current?.focusItem(id);
    select(id);
  }

  /** The card's Focus button: opens the path to the person and their own team, and centres them. */
  function focusPerson(id: string) {
    expansion.expandPathTo(id);
    expansion.expand(id);
    view.centreOn(id);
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

  /** The person card, the same in the panel and the drawer except for `layout`. */
  function personCard(layout: 'panel' | 'drawer') {
    if (!selected) return null;
    return (
      <OrgPersonCard
        key={selected.id}
        layout={layout}
        person={selected}
        manager={selected.managerId ? tree.byId.get(selected.managerId) : undefined}
        onClose={clearSelection}
        onSelectManager={selectManager}
        onFocus={() => focusPerson(selected.id)}
        today={today}
      />
    );
  }
  // From 768px the card floats over the canvas's bottom-right corner; on phones it's a drawer.
  const cardBesideChart = wide && selected !== undefined;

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
      <p role="status" className={styles['org-chart-view__message']}>
        {unknownId && "That person isn't in the org chart"}
      </p>
      <OrgChartCanvas
        ref={canvasRef}
        besideCard={cardBesideChart}
        overlays={
          <>
            <OrgChartLegend
              departments={departments}
              highlighted={department}
              besideCard={cardBesideChart}
            />
            {cardBesideChart && personCard('panel')}
          </>
        }
      >
        <OrgTree
          ref={treeRef}
          tree={tree}
          expansion={expansion}
          viewerId={viewerId}
          selectedId={selected?.id}
          highlightedDepartment={department}
          zoom={view.zoom}
          onSelect={select}
          onClearSelection={clearSelection}
          today={today}
        />
      </OrgChartCanvas>
      {!wide && (
        // Always rendered on phones, so closing runs the drawer's own close.
        <Drawer
          side="bottom"
          open={selected !== undefined}
          onClose={clearSelection}
          title={selected?.displayName ?? ''}
          flush
        >
          {personCard('drawer')}
        </Drawer>
      )}
    </>
  );
}
