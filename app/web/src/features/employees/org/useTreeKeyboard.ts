import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { nearestVisible, treeKeyAction, type OrgTree } from './orgTreeModel';
import type { OrgExpansion } from './useOrgExpansion';

/** Marks the card inside a tree item, which is what scrolls into view when the item is focused. */
export const CARD_ATTRIBUTE = 'data-org-card';
/** Holds the person's ID on their tree item, so a card can be found to scroll to. */
export const ITEM_ID_ATTRIBUTE = 'data-org-id';

type TreeKeyboardOptions = {
  tree: OrgTree;
  expansion: OrgExpansion;
  /** The showing cards in reading order (`visibleNodes`). */
  visible: readonly string[];
  /** The person selected in the URL, if any. Focus follows it when it changes. */
  selectedId: string | undefined;
  /** Where focus starts when nobody is selected, e.g. the viewer. */
  initialFocusId: string | undefined;
  /** Enter or Space on a card. */
  onSelect: (id: string) => void;
};

export type TreeKeyboard = {
  /** The one person whose item is in the Tab order (`tabIndex={0}`); everyone else is -1. */
  focusedId: string | undefined;
  /** For the tree element: arrow keys, Home, End, Enter, Space and `*`. */
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  /** Moves focus to a person's item, e.g. after a click on their card or toggle. */
  focusItem: (id: string) => void;
  /** A ref callback for each person's tree item, so focus can be moved to it. */
  itemRef: (id: string) => (element: HTMLElement | null) => void;
};

/** Focuses a tree item and scrolls its card (not its whole subtree) into view. */
function focusElement(item: HTMLElement) {
  item.focus({ preventScroll: true });
  const card = item.querySelector(`:scope > [${CARD_ATTRIBUTE}]`) ?? item;
  // scrollIntoView is missing in jsdom.
  card.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
}

/**
 * The WAI-ARIA tree pattern's keyboard support, with a roving `tabIndex`: the tree is a single
 * Tab stop, and the arrow keys move between cards (see `treeKeyAction` for every key). If the
 * focused card is hidden by closing a team above it, focus stays on the card that closed.
 */
export function useTreeKeyboard({
  tree,
  expansion,
  visible,
  selectedId,
  initialFocusId,
  onSelect,
}: TreeKeyboardOptions): TreeKeyboard {
  const [focusTarget, setFocusTarget] = useState(selectedId ?? initialFocusId);

  // Focus follows a new selection (a click, Enter, Back, or a link), during render.
  const [lastSelectedId, setLastSelectedId] = useState(selectedId);
  if (selectedId !== lastSelectedId) {
    setLastSelectedId(selectedId);
    if (selectedId && tree.byId.has(selectedId)) setFocusTarget(selectedId);
  }

  const focusedId =
    (focusTarget && nearestVisible(tree, focusTarget, expansion.expanded)) ?? visible[0];

  const items = useRef(new Map<string, HTMLElement>());
  // Set when a key or click moves focus; the item only exists after the next render.
  const pendingFocus = useRef(false);
  useEffect(() => {
    if (!pendingFocus.current || !focusedId) return;
    pendingFocus.current = false;
    const item = items.current.get(focusedId);
    if (item) focusElement(item);
  }, [focusedId]);

  function focusItem(id: string) {
    setFocusTarget(id);
    const item = items.current.get(id);
    if (id === focusedId && item) focusElement(item);
    else pendingFocus.current = true;
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    // Leave browser and screen reader shortcuts alone.
    if (!focusedId || event.ctrlKey || event.altKey || event.metaKey) return;
    const action = treeKeyAction(tree, expansion.expanded, visible, focusedId, event.key);
    if (!action) return;
    event.preventDefault();
    switch (action.type) {
      case 'focus':
        return focusItem(action.id);
      case 'expand':
        return expansion.expand(action.id);
      case 'collapse':
        return expansion.collapse(action.id);
      case 'expandMany':
        return expansion.expandMany(action.ids);
      case 'select':
        return onSelect(action.id);
    }
  }

  return {
    focusedId,
    onKeyDown,
    focusItem,
    itemRef: (id) => (element) => {
      if (element) items.current.set(id, element);
      else items.current.delete(id);
    },
  };
}
