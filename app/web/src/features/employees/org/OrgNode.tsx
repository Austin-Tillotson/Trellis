import { useId } from 'react';
import { Avatar } from '../../../components/ui/Avatar';
import { classNames } from '../../../lib/classNames';
import { absenceLabel } from '../../../lib/dates';
import styles from './OrgNode.module.css';
import { childrenOf, hiddenCount, type OrgTree } from './orgTreeModel';
import type { OrgChartPerson } from './queries';
import { CARD_ATTRIBUTE, ITEM_ID_ATTRIBUTE } from './useTreeKeyboard';

/** What every card in the tree needs to know, passed down unchanged. */
export type OrgNodeContext = {
  tree: OrgTree<OrgChartPerson>;
  expanded: ReadonlySet<string>;
  viewerId: string | undefined;
  selectedId: string | undefined;
  /** The highlighted department's slug: everyone outside it is dimmed. */
  highlightedDepartment: string | undefined;
  /** The one item in the Tab order. */
  focusedId: string | undefined;
  onSelect: (id: string) => void;
  onToggle: (id: string) => void;
  itemRef: (id: string) => (element: HTMLElement | null) => void;
  /** Today's company date, for "Out until Fri". */
  today: string;
};

type OrgNodeProps = {
  id: string;
  /** 1 for a top-level card. */
  level: number;
  /** 1-based position among the person's siblings, and how many siblings there are. */
  position: number;
  setSize: number;
  context: OrgNodeContext;
};

/** "Out until Friday" → "out until Friday", to follow a comma. */
function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/** "6 people" / "1 person". */
function people(count: number): string {
  return count === 1 ? '1 person' : `${count} people`;
}

/**
 * One person in the org chart: a tree item holding their card, the toggle that opens or closes
 * their team ("−" or "+N", the people it hides), and, when open, their team as a nested group.
 *
 * The item is named by the person's name (and "You", and ", out until Friday" for someone out
 * today), not the card's whole content, so a screen reader announces "Jordan Reyes, expanded,
 * level 3" rather than reading out the team below. Out today shows as an amber dot, with the
 * short label ("Out until Fri") as its tooltip.
 */
export function OrgNode({ id, level, position, setSize, context }: OrgNodeProps) {
  const { tree, expanded, viewerId, selectedId, focusedId } = context;
  const titleId = useId();
  const person = tree.byId.get(id);
  if (!person) return null;

  const team = childrenOf(tree, id);
  const hasTeam = team.length > 0;
  const isOpen = hasTeam && expanded.has(id);
  const isViewer = id === viewerId;
  const isSelected = id === selectedId;
  // Dimmed cards stay focusable and are announced as normal: the highlight is visual only.
  const isDimmed =
    context.highlightedDepartment !== undefined &&
    person.department.slug !== context.highlightedDepartment;
  const hidden = hiddenCount(tree, id, expanded);
  const absence = person.currentAbsence;
  const name = `${person.displayName}${isViewer ? ' You' : ''}${
    absence ? `, ${lowerFirst(absenceLabel(absence, context.today, { long: true }))}` : ''
  }`;

  return (
    <li
      ref={context.itemRef(id)}
      {...{ [ITEM_ID_ATTRIBUTE]: id }}
      role="treeitem"
      aria-level={level}
      aria-posinset={position}
      aria-setsize={setSize}
      aria-expanded={hasTeam ? isOpen : undefined}
      aria-selected={isSelected}
      aria-label={name}
      aria-describedby={titleId}
      tabIndex={id === focusedId ? 0 : -1}
      className={styles['org-node__item']}
    >
      <div
        {...{ [CARD_ATTRIBUTE]: '' }}
        className={classNames(
          styles['org-node'],
          isViewer && styles['org-node--viewer'],
          isSelected && styles['org-node--selected'],
          isDimmed && styles['org-node--dimmed'],
          absence && styles['org-node--away'],
        )}
        onClick={() => context.onSelect(id)}
      >
        <span
          className={styles['org-node__bar']}
          style={{ backgroundColor: person.department.color }}
          aria-hidden="true"
        />
        <Avatar initials={person.initials} color={person.avatarColor} size="sm" />
        <span className={styles['org-node__text']}>
          <span className={styles['org-node__name']}>{person.displayName}</span>
          <span id={titleId} className={styles['org-node__title']} title={person.jobTitle}>
            {person.jobTitle}
          </span>
        </span>
        {isViewer && <span className={styles['org-node__badge']}>You</span>}
        {absence && (
          <span
            className={styles['org-node__away']}
            title={absenceLabel(absence, context.today)}
            aria-hidden="true"
          />
        )}
      </div>
      {hasTeam && (
        // Mouse only: the keyboard opens and closes teams with the arrow keys on the item.
        <button
          type="button"
          tabIndex={-1}
          className={classNames(
            styles['org-node__toggle'],
            !isOpen && styles['org-node__toggle--closed'],
          )}
          aria-label={
            isOpen
              ? `Collapse ${person.displayName}'s team`
              : `Expand ${person.displayName}'s team, ${people(hidden)}`
          }
          onClick={() => context.onToggle(id)}
        >
          {isOpen ? '−' : `+${hidden}`}
        </button>
      )}
      {isOpen && (
        <ul role="group" className={styles['org-node__children']}>
          {team.map((childId, index) => (
            <OrgNode
              key={childId}
              id={childId}
              level={level + 1}
              position={index + 1}
              setSize={team.length}
              context={context}
            />
          ))}
        </ul>
      )}
    </li>
  );
}
