// The org chart's tree, built from the flat `orgChart` list, and the questions the chart asks of
// it: who is above someone, how many people a closed card hides, and which cards are showing.
// Pure functions only (no React), so they're unit-tested on small fixture trees.

/** The least a person needs to be placed in the tree. */
export type OrgEntry = {
  id: string;
  /** Their manager's ID, or `null` (or missing) for the CEO. */
  managerId?: string | null;
};

export type OrgTree<T extends OrgEntry = OrgEntry> = {
  /** The top-level cards: the CEO first, then anyone whose manager isn't in the list. */
  roots: readonly string[];
  byId: ReadonlyMap<string, T>;
  /** Each person's direct reports, in the order of the input list. Empty for no reports. */
  childrenOf: ReadonlyMap<string, readonly string[]>;
  /** Each person's manager in the tree, or `null` for a top-level card. */
  parentOf: ReadonlyMap<string, string | null>;
  /** How many people are below each person in the tree: direct and indirect reports. */
  teamSizeOf: ReadonlyMap<string, number>;
};

const NO_CHILDREN: readonly string[] = [];

/**
 * Builds the tree from a flat list of people.
 *
 * - **Order:** reports keep the order of `people`. The `orgChart` query returns people sorted by
 *   last name then first name, so every team is too.
 * - **Missing managers:** anyone whose `managerId` isn't in the list (an inactive manager, say)
 *   becomes an extra top-level card after the CEO.
 * - **Loops:** people in a loop of managers (A manages B, B manages A) can't be reached from a top
 *   card. The loop is broken where it's found: that person becomes a top-level card, with a
 *   `console.warn`, so every person appears exactly once and rendering can't recurse forever.
 *
 * @param people - Everyone in the chart, each once.
 */
export function buildOrgTree<T extends OrgEntry>(people: readonly T[]): OrgTree<T> {
  const byId = new Map(people.map((person) => [person.id, person]));
  const managerOf = (id: string) => {
    const managerId = byId.get(id)?.managerId;
    return managerId && byId.has(managerId) ? managerId : null;
  };

  const childrenOf = new Map<string, string[]>();
  const parentOf = new Map<string, string | null>();
  const ceos: string[] = [];
  const orphans: string[] = [];
  for (const person of people) {
    const managerId = managerOf(person.id);
    parentOf.set(person.id, managerId);
    if (managerId) {
      const team = childrenOf.get(managerId);
      if (team) team.push(person.id);
      else childrenOf.set(managerId, [person.id]);
    } else if (person.managerId) {
      orphans.push(person.id);
    } else {
      ceos.push(person.id);
    }
  }
  const roots = [...ceos, ...orphans];

  const reached = new Set<string>();
  const reach = (from: string) => {
    const stack = [from];
    while (stack.length > 0) {
      const id = stack.pop()!;
      reached.add(id);
      stack.push(...(childrenOf.get(id) ?? NO_CHILDREN));
    }
  };
  roots.forEach(reach);

  // Anyone not reached is in a loop, or below one. Walk up from them until a person repeats:
  // that person is on the loop, so cutting them from their manager frees the whole loop.
  for (const person of people) {
    if (reached.has(person.id)) continue;
    const seen = new Set<string>();
    let id = person.id;
    while (!seen.has(id)) {
      seen.add(id);
      id = managerOf(id)!; // Never null here: a person without a manager would be a root.
    }
    const managerId = managerOf(id)!;
    childrenOf.set(
      managerId,
      (childrenOf.get(managerId) ?? []).filter((child) => child !== id),
    );
    parentOf.set(id, null);
    roots.push(id);
    console.warn(`Org chart: a reporting loop was broken at ${id} (managed by ${managerId}).`);
    reach(id);
  }

  return {
    roots,
    byId,
    childrenOf,
    parentOf,
    teamSizeOf: teamSizes(roots, childrenOf),
  };
}

/**
 * How many people are below each person: their direct reports plus everyone below those.
 *
 * @param roots - The top-level people.
 * @param childrenOf - Each person's direct reports.
 */
export function teamSizes(
  roots: readonly string[],
  childrenOf: ReadonlyMap<string, readonly string[]>,
): Map<string, number> {
  const sizes = new Map<string, number>();
  // Post-order without recursion, so a very deep tree can't overflow the stack.
  const stack: { id: string; done: boolean }[] = roots.map((id) => ({ id, done: false }));
  while (stack.length > 0) {
    const entry = stack.pop()!;
    const children = childrenOf.get(entry.id) ?? NO_CHILDREN;
    if (entry.done) {
      sizes.set(
        entry.id,
        children.reduce((total, child) => total + 1 + (sizes.get(child) ?? 0), 0),
      );
    } else {
      stack.push({ id: entry.id, done: true });
      for (const child of children) stack.push({ id: child, done: false });
    }
  }
  return sizes;
}

/** A person's direct reports in the tree; empty for none or an unknown ID. */
export function childrenOf(tree: OrgTree, id: string): readonly string[] {
  return tree.childrenOf.get(id) ?? NO_CHILDREN;
}

/**
 * The IDs from the top of the tree down to a person, ending with them. Opening every ID but the
 * last makes the person visible.
 *
 * @returns The path, or `[]` for someone not in the tree.
 */
export function pathTo(tree: OrgTree, id: string): string[] {
  if (!tree.byId.has(id)) return [];
  const path = [id];
  for (let parent = tree.parentOf.get(id); parent; parent = tree.parentOf.get(parent)) {
    path.unshift(parent);
  }
  return path;
}

/**
 * How many people are hidden below a card: everyone below it when it's closed (the "+N" on its
 * toggle), none when it's open.
 */
export function hiddenCount(tree: OrgTree, id: string, expanded: ReadonlySet<string>): number {
  return expanded.has(id) ? 0 : (tree.teamSizeOf.get(id) ?? 0);
}

/**
 * Everyone whose card is showing, in reading order (depth-first: a person, then their team). The
 * order the arrow keys move through.
 */
export function visibleNodes(tree: OrgTree, expanded: ReadonlySet<string>): string[] {
  const visible: string[] = [];
  const stack = [...tree.roots].reverse();
  while (stack.length > 0) {
    const id = stack.pop()!;
    visible.push(id);
    if (expanded.has(id)) stack.push(...[...childrenOf(tree, id)].reverse());
  }
  return visible;
}

/**
 * The person whose card stands in for `id` when it's hidden: `id` itself if showing, otherwise
 * its nearest ancestor that is. Keeps keyboard focus on a card that exists after a collapse.
 */
export function nearestVisible(
  tree: OrgTree,
  id: string,
  expanded: ReadonlySet<string>,
): string | undefined {
  const path = pathTo(tree, id);
  // The first closed card on the path from the top hides everything below it.
  const closed = path.findIndex((step, index) => index < path.length - 1 && !expanded.has(step));
  return closed === -1 ? path.at(-1) : path[closed];
}

/** What a key press in the tree does. */
export type TreeKeyAction =
  | { type: 'focus'; id: string }
  | { type: 'expand'; id: string }
  | { type: 'collapse'; id: string }
  | { type: 'select'; id: string }
  | { type: 'expandMany'; ids: string[] };

/**
 * The WAI-ARIA tree pattern's keys, for the card with focus:
 *
 * | Key | Action |
 * |---|---|
 * | ↓ / ↑ | Next / previous visible person |
 * | → | Closed: open. Open: move to first report |
 * | ← | Open: close. Closed or no reports: move to manager |
 * | Home / End | First / last visible person |
 * | Enter / Space | Select |
 * | `*` | Open every sibling (and the person) that has a team |
 *
 * @param key - `KeyboardEvent.key`.
 * @param focusedId - The person whose card has focus.
 * @param visible - From {@link visibleNodes}, for the same `expanded`.
 * @returns What to do, or `null` for a key the tree doesn't handle (or nowhere to move).
 */
export function treeKeyAction(
  tree: OrgTree,
  expanded: ReadonlySet<string>,
  visible: readonly string[],
  focusedId: string,
  key: string,
): TreeKeyAction | null {
  const index = visible.indexOf(focusedId);
  const hasTeam = childrenOf(tree, focusedId).length > 0;
  const isOpen = hasTeam && expanded.has(focusedId);
  const focus = (id: string | null | undefined): TreeKeyAction | null =>
    id && id !== focusedId ? { type: 'focus', id } : null;

  switch (key) {
    case 'ArrowDown':
      return focus(visible[index + 1]);
    case 'ArrowUp':
      return index > 0 ? focus(visible[index - 1]) : null;
    case 'ArrowRight':
      if (!hasTeam) return null;
      return isOpen ? focus(childrenOf(tree, focusedId)[0]) : { type: 'expand', id: focusedId };
    case 'ArrowLeft':
      return isOpen ? { type: 'collapse', id: focusedId } : focus(tree.parentOf.get(focusedId));
    case 'Home':
      return focus(visible[0]);
    case 'End':
      return focus(visible.at(-1));
    case 'Enter':
    case ' ':
      return { type: 'select', id: focusedId };
    case '*': {
      const parent = tree.parentOf.get(focusedId);
      const siblings = parent ? childrenOf(tree, parent) : tree.roots;
      const ids = siblings.filter((id) => childrenOf(tree, id).length > 0 && !expanded.has(id));
      return ids.length > 0 ? { type: 'expandMany', ids } : null;
    }
    default:
      return null;
  }
}
