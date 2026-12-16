import { ChevronsDownUp, ChevronsUpDown, Crosshair, Minus, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button } from '../../../components/ui/Button';
import { IconButton } from '../../../components/ui/IconButton';
import { SearchField } from '../../../components/ui/SearchField';
import { Select } from '../../../components/ui/Select';
import { formatZoom, type ChartDepartment } from './orgChartModel';
import styles from './OrgChartToolbar.module.css';

type OrgChartToolbarProps = {
  /** Everyone's name: those matching what's typed in Find someone are listed under the box. */
  names: readonly string[];
  /**
   * Finds someone by their exact name (case and extra spaces ignored).
   *
   * @returns Whether anyone was found.
   */
  onFind: (name: string) => boolean;
  departments: readonly ChartDepartment[];
  /** The highlighted department's slug, or `''` for none. */
  department: string;
  onDepartmentChange: (slug: string) => void;
  /** Center on me; left out when the viewer isn't in the chart. */
  onCenterOnMe: (() => void) | undefined;
  onExpandAll: () => void;
  onCollapseAll: () => void;
  zoom: number;
  /** Left out at the largest (or smallest) zoom. */
  onZoomIn: (() => void) | undefined;
  onZoomOut: (() => void) | undefined;
};

/**
 * The controls above the org chart: find someone, highlight a department, center on me, open or
 * close every team, and zoom. Wraps onto more lines on narrow screens.
 */
export function OrgChartToolbar({
  names,
  onFind,
  departments,
  department,
  onDepartmentChange,
  onCenterOnMe,
  onExpandAll,
  onCollapseAll,
  zoom,
  onZoomIn,
  onZoomOut,
}: OrgChartToolbarProps) {
  const [query, setQuery] = useState('');
  const [notFound, setNotFound] = useState<string | null>(null);

  function find(name: string) {
    setNotFound(onFind(name) ? null : name.trim());
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (query.trim()) find(query);
  }

  return (
    <div className={styles['org-chart-toolbar']}>
      <form role="search" className={styles['org-chart-toolbar__find']} onSubmit={submit}>
        <SearchField
          label="Find someone in the chart"
          placeholder="Find someone in the chart"
          value={query}
          onChange={(value) => {
            setQuery(value);
            setNotFound(null);
          }}
          suggestions={names}
          onPick={find}
        />
        <p role="status" className={styles['org-chart-toolbar__message']}>
          {notFound && `No one called "${notFound}"`}
        </p>
      </form>
      <Select
        label="Highlight a department"
        hideLabel
        className={styles['org-chart-toolbar__department']}
        placeholder="All departments"
        options={departments.map((d) => ({ value: d.slug, label: d.name }))}
        value={department}
        onChange={onDepartmentChange}
      />
      <Button icon={Crosshair} onClick={onCenterOnMe} disabled={!onCenterOnMe}>
        Center on me
      </Button>
      <Button icon={ChevronsUpDown} onClick={onExpandAll}>
        Expand all
      </Button>
      <Button icon={ChevronsDownUp} onClick={onCollapseAll}>
        Collapse all
      </Button>
      <div role="group" aria-label="Zoom" className={styles['org-chart-toolbar__zoom']}>
        <IconButton
          icon={Minus}
          label="Zoom out"
          size="sm"
          onClick={onZoomOut}
          disabled={!onZoomOut}
        />
        <span className={styles['org-chart-toolbar__zoom-level']} aria-live="polite">
          {formatZoom(zoom)}
        </span>
        <IconButton icon={Plus} label="Zoom in" size="sm" onClick={onZoomIn} disabled={!onZoomIn} />
      </div>
    </div>
  );
}
