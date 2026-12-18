import { useImperativeHandle, useMemo, type Ref } from 'react';
import { OrgNode, type OrgNodeContext } from './OrgNode';
import styles from './OrgTree.module.css';
import { visibleNodes, type OrgTree as OrgTreeData } from './orgTreeModel';
import type { OrgChartPerson } from './queries';
import type { OrgExpansion } from './useOrgExpansion';
import { useTreeKeyboard } from './useTreeKeyboard';

type OrgTreeProps = {
  tree: OrgTreeData<OrgChartPerson>;
  /** Which teams are open, from `useOrgExpansion`. */
  expansion: OrgExpansion;
  viewerId: string | undefined;
  selectedId: string | undefined;
  /** The highlighted department's slug: everyone outside it is dimmed. */
  highlightedDepartment?: string;
  /** The chart's zoom, as a fraction (1 is 100%), applied with CSS `zoom`. */
  zoom?: number;
  /** A click on a card, or Enter or Space on it. */
  onSelect: (id: string) => void;
  /** Escape in the tree, while someone is selected. */
  onClearSelection?: () => void;
  /** Today's company date, for who's out ("Out until Fri"). */
  today: string;
  /** For moving focus into the tree from outside it, e.g. after Find someone. */
  ref?: Ref<OrgTreeHandle>;
};

export type OrgTreeHandle = {
  /** Focuses a person's card once it shows (open their path in the same event). */
  focusItem: (id: string) => void;
};

/**
 * The org chart as a WAI-ARIA tree: one Tab stop, arrow keys to move, nested groups for teams.
 * Focus starts on the selected person, or else the viewer. Escape clears the selection. A click
 * on a card or its toggle also moves focus there, so the keyboard carries on from wherever the
 * mouse was.
 */
export function OrgTree({
  tree,
  expansion,
  viewerId,
  selectedId,
  highlightedDepartment,
  zoom = 1,
  onSelect,
  onClearSelection,
  today,
  ref,
}: OrgTreeProps) {
  const visible = useMemo(() => visibleNodes(tree, expansion.expanded), [tree, expansion.expanded]);
  const keyboard = useTreeKeyboard({
    tree,
    expansion,
    visible,
    selectedId,
    initialFocusId: viewerId,
    onSelect,
  });
  useImperativeHandle(ref, () => ({ focusItem: keyboard.focusItem }), [keyboard.focusItem]);

  const context: OrgNodeContext = {
    tree,
    expanded: expansion.expanded,
    viewerId,
    selectedId,
    highlightedDepartment,
    focusedId: keyboard.focusedId,
    onSelect: (id) => {
      keyboard.focusItem(id);
      onSelect(id);
    },
    onToggle: (id) => {
      keyboard.focusItem(id);
      expansion.toggle(id);
    },
    itemRef: keyboard.itemRef,
    today,
  };

  return (
    <ul
      role="tree"
      aria-label="Org chart"
      className={styles['org-tree']}
      // CSS zoom (not a transform), so layout, scrolling and focus outlines stay correct.
      style={zoom === 1 ? undefined : { zoom }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && selectedId && onClearSelection) {
          event.preventDefault();
          onClearSelection();
          return;
        }
        keyboard.onKeyDown(event);
      }}
    >
      {tree.roots.map((id, index) => (
        <OrgNode
          key={id}
          id={id}
          level={1}
          position={index + 1}
          setSize={tree.roots.length}
          context={context}
        />
      ))}
    </ul>
  );
}
