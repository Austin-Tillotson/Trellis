import { useViewer } from '../viewer/useViewer';
import styles from './DashboardPage.module.css';
import { DashboardEmptyState } from './DashboardEmptyState';
import { Greeting } from './Greeting';
import { arrangeWidgets, DASHBOARD_WIDGETS, type DashboardWidget } from './widgets';

type DashboardPageProps = {
  /** The widgets to lay out. Defaults to the registry; tests pass their own. */
  widgets?: readonly DashboardWidget[];
};

/**
 * The home page: a greeting, then the widgets for the signed-in person's role, laid out as a
 * stats row above a main and a side column (the Graphite home mockup). With no widgets to show,
 * an empty state instead. Widgets wait until the person (and so their role) is known.
 */
export function DashboardPage({ widgets = DASHBOARD_WIDGETS }: DashboardPageProps) {
  const viewerState = useViewer();
  const { viewer } = viewerState;
  const layout = arrangeWidgets(widgets, viewer?.role);
  const hasColumns = layout.main.length > 0 || layout.side.length > 0;

  return (
    <div className={styles['dashboard']}>
      <Greeting viewerState={viewerState} />
      {viewer &&
        (layout.stats.length === 0 && !hasColumns ? (
          <DashboardEmptyState />
        ) : (
          <>
            {layout.stats.length > 0 && (
              <div className={styles['dashboard__stats']}>{renderWidgets(layout.stats)}</div>
            )}
            {hasColumns && (
              <div className={styles['dashboard__columns']}>
                <div className={styles['dashboard__main']}>{renderWidgets(layout.main)}</div>
                <div className={styles['dashboard__side']}>{renderWidgets(layout.side)}</div>
              </div>
            )}
          </>
        ))}
    </div>
  );
}

function renderWidgets(widgets: readonly DashboardWidget[]) {
  return widgets.map(({ id, component: Widget }) => <Widget key={id} />);
}
