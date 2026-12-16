// The toolbar's questions about the chart: which departments it has, who a typed name means, who
// to open for a department, and the zoom steps. Pure functions, unit-tested.
import { pathTo, type OrgEntry, type OrgTree } from './orgTreeModel';

/** A department as the chart's people carry it. */
export type ChartDepartment = { id: string; name: string; slug: string; color: string };

type Person = OrgEntry & { displayName: string; department: ChartDepartment };

/** The departments of the people in the chart, each once, by name. */
export function departmentsIn(people: readonly Person[]): ChartDepartment[] {
  const byId = new Map(people.map((person) => [person.department.id, person.department]));
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Lower case with spaces trimmed and collapsed, for comparing names as typed. */
function normalise(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

/**
 * The person whose name is exactly `text`, ignoring case and extra spaces. If two people share the
 * name, the first in the list (sorted by name) wins.
 */
export function findByName<T extends Person>(people: readonly T[], text: string): T | undefined {
  const wanted = normalise(text);
  if (wanted === '') return undefined;
  return people.find((person) => normalise(person.displayName) === wanted);
}

/**
 * Everyone who must be open for every member of a department to show: the people above each
 * member. Members' own teams stay as they are.
 */
export function openForDepartment<T extends Person>(tree: OrgTree<T>, slug: string): string[] {
  const open = new Set<string>();
  for (const person of tree.byId.values()) {
    if (person.department.slug !== slug) continue;
    for (const id of pathTo(tree, person.id).slice(0, -1)) open.add(id);
  }
  return [...open];
}

/** The zoom steps, as fractions: 50%, 75%, 100% and 125%. */
export const ZOOM_LEVELS = [0.5, 0.75, 1, 1.25] as const;
export const DEFAULT_ZOOM = 1;

/**
 * The next zoom step in or out from `zoom`, or `zoom` itself at either end.
 *
 * @param direction - `1` to zoom in, `-1` to zoom out.
 */
export function stepZoom(zoom: number, direction: 1 | -1): number {
  const index = ZOOM_LEVELS.findIndex((level) => level === zoom);
  const next = ZOOM_LEVELS[(index === -1 ? ZOOM_LEVELS.indexOf(DEFAULT_ZOOM) : index) + direction];
  return next ?? zoom;
}

/** "75%" for 0.75. */
export function formatZoom(zoom: number): string {
  return `${Math.round(zoom * 100)}%`;
}

/**
 * The person card's Team fact: "No reports", "Leads 3" when everyone below reports to them
 * directly, or "Leads 12 (3 direct)".
 *
 * @param teamSize - Everyone below them, at any depth.
 * @param directReportCount - Those who report to them directly.
 */
export function describeTeam(teamSize: number, directReportCount: number): string {
  if (teamSize === 0) return 'No reports';
  if (teamSize === directReportCount) return `Leads ${teamSize}`;
  return `Leads ${teamSize} (${directReportCount} direct)`;
}
