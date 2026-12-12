import { useState } from 'react';
import { childrenOf, pathTo, type OrgTree } from './orgTreeModel';

export type OrgExpansion = {
  /** The people whose teams are showing. */
  expanded: ReadonlySet<string>;
  toggle: (id: string) => void;
  expand: (id: string) => void;
  collapse: (id: string) => void;
  /** Opens several teams at once (the `*` key). */
  expandMany: (ids: readonly string[]) => void;
  /** Opens everyone above a person, so their card shows. Their own team is left as it is. */
  expandPathTo: (id: string) => void;
  /** Opens every team. */
  expandAll: () => void;
  /** Closes every team, leaving only the top-level cards. */
  collapseAll: () => void;
};

/** `expanded` plus `ids`; the same set if nothing was added, so React can skip the update. */
function withAll(expanded: ReadonlySet<string>, ids: readonly string[]): ReadonlySet<string> {
  if (ids.every((id) => expanded.has(id))) return expanded;
  return new Set([...expanded, ...ids]);
}

/** Everyone above `id`: their path without them. */
function above(tree: OrgTree, id: string): string[] {
  return pathTo(tree, id).slice(0, -1);
}

/**
 * Which teams are open in the org chart. It starts with the viewer's reporting line open and
 * their own team showing (the path to them, plus them), and the selected person's path too.
 * Whenever the selection (from the URL) changes, the path to the newly selected person opens, so
 * they're always visible. Nothing here is kept in the URL.
 *
 * @param tree - The chart.
 * @param viewerId - The signed-in employee.
 * @param selectedId - The person selected in the URL, if any.
 */
export function useOrgExpansion(
  tree: OrgTree,
  viewerId: string | undefined,
  selectedId: string | undefined,
): OrgExpansion {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => {
    const viewerPath = viewerId ? pathTo(tree, viewerId) : [];
    return new Set([...viewerPath, ...(selectedId ? above(tree, selectedId) : [])]);
  });

  // A new selection opens the path to it, during render so no frame shows it hidden.
  const [lastSelectedId, setLastSelectedId] = useState(selectedId);
  if (selectedId !== lastSelectedId) {
    setLastSelectedId(selectedId);
    if (selectedId) setExpanded((current) => withAll(current, above(tree, selectedId)));
  }

  const update = (change: (next: Set<string>) => void) =>
    setExpanded((current) => {
      const next = new Set(current);
      change(next);
      return next;
    });

  return {
    expanded,
    toggle: (id) => update((next) => (next.has(id) ? next.delete(id) : next.add(id))),
    expand: (id) => setExpanded((current) => withAll(current, [id])),
    collapse: (id) => update((next) => next.delete(id)),
    expandMany: (ids) => setExpanded((current) => withAll(current, ids)),
    expandPathTo: (id) => setExpanded((current) => withAll(current, above(tree, id))),
    expandAll: () =>
      setExpanded(new Set([...tree.byId.keys()].filter((id) => childrenOf(tree, id).length > 0))),
    collapseAll: () => setExpanded(new Set()),
  };
}
