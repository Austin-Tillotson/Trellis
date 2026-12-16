import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildOrgTree,
  hiddenCount,
  nearestVisible,
  pathTo,
  treeKeyAction,
  visibleNodes,
  type OrgEntry,
} from './orgTreeModel';

/**
 * A small company, listed out of tree order (as the API sorts by name, not by level):
 *
 *     ceo
 *     ├─ a
 *     │  ├─ a1
 *     │  └─ a2
 *     │     └─ a2x
 *     └─ b
 *        └─ b1
 */
const PEOPLE: OrgEntry[] = [
  { id: 'a1', managerId: 'a' },
  { id: 'a', managerId: 'ceo' },
  { id: 'b1', managerId: 'b' },
  { id: 'a2', managerId: 'a' },
  { id: 'ceo', managerId: null },
  { id: 'b', managerId: 'ceo' },
  { id: 'a2x', managerId: 'a2' },
];

const tree = buildOrgTree(PEOPLE);
const open = (...ids: string[]) => new Set(ids);

afterEach(() => vi.restoreAllMocks());

describe('buildOrgTree', () => {
  it('links everyone to their manager, keeping the input order within each team', () => {
    expect(tree.roots).toEqual(['ceo']);
    expect(tree.childrenOf.get('ceo')).toEqual(['a', 'b']);
    expect(tree.childrenOf.get('a')).toEqual(['a1', 'a2']);
    expect(tree.childrenOf.get('a1')).toBeUndefined();
    expect(tree.parentOf.get('a2x')).toBe('a2');
    expect(tree.parentOf.get('ceo')).toBeNull();
    expect(tree.byId.get('b1')).toBe(PEOPLE[2]);
  });

  it('counts everyone below each person', () => {
    expect(Object.fromEntries(tree.teamSizeOf)).toEqual({
      ceo: 6,
      a: 3,
      a1: 0,
      a2: 1,
      a2x: 0,
      b: 1,
      b1: 0,
    });
  });

  it('makes people whose manager is missing extra top-level cards, after the CEO', () => {
    const orphaned = buildOrgTree([
      { id: 'x', managerId: 'gone' },
      { id: 'x1', managerId: 'x' },
      { id: 'ceo', managerId: null },
      { id: 'y', managerId: 'also-gone' },
    ]);
    expect(orphaned.roots).toEqual(['ceo', 'x', 'y']);
    expect(orphaned.parentOf.get('x')).toBeNull();
    expect(orphaned.childrenOf.get('x')).toEqual(['x1']);
  });

  it('breaks a loop of managers where it finds it, keeping everyone once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    // ceo stands alone; p and q manage each other; r reports to q.
    const looped = buildOrgTree([
      { id: 'ceo', managerId: null },
      { id: 'r', managerId: 'q' },
      { id: 'p', managerId: 'q' },
      { id: 'q', managerId: 'p' },
    ]);

    expect(looped.roots).toEqual(['ceo', 'q']);
    expect(looped.parentOf.get('q')).toBeNull();
    expect(looped.childrenOf.get('q')).toEqual(['r', 'p']);
    expect(looped.childrenOf.get('p')).toEqual([]);
    expect(visibleNodes(looped, open('q', 'p'))).toEqual(['ceo', 'q', 'r', 'p']);
    expect(looped.teamSizeOf.get('q')).toBe(2);
    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0]?.[0]).toMatch(/loop was broken at q/);
  });

  it('breaks someone managing themselves', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const selfManaged = buildOrgTree([
      { id: 'ceo', managerId: null },
      { id: 's', managerId: 's' },
    ]);
    expect(selfManaged.roots).toEqual(['ceo', 's']);
    expect(selfManaged.childrenOf.get('s')).toEqual([]);
  });

  it('builds an empty tree from an empty list', () => {
    expect(buildOrgTree([]).roots).toEqual([]);
  });
});

describe('pathTo', () => {
  it('lists everyone from the top down to the person, ending with them', () => {
    expect(pathTo(tree, 'a2x')).toEqual(['ceo', 'a', 'a2', 'a2x']);
    expect(pathTo(tree, 'ceo')).toEqual(['ceo']);
  });

  it('is empty for someone not in the tree', () => {
    expect(pathTo(tree, 'nobody')).toEqual([]);
  });
});

describe('hiddenCount', () => {
  it('is the whole team below a closed card, and 0 for an open one or someone with no team', () => {
    expect(hiddenCount(tree, 'a', open())).toBe(3);
    expect(hiddenCount(tree, 'ceo', open())).toBe(6);
    expect(hiddenCount(tree, 'a', open('a'))).toBe(0);
    expect(hiddenCount(tree, 'a1', open())).toBe(0);
  });
});

describe('visibleNodes', () => {
  it('lists the showing cards in reading order: a person, then their team', () => {
    expect(visibleNodes(tree, open())).toEqual(['ceo']);
    expect(visibleNodes(tree, open('ceo'))).toEqual(['ceo', 'a', 'b']);
    expect(visibleNodes(tree, open('ceo', 'a', 'a2', 'b'))).toEqual([
      'ceo',
      'a',
      'a1',
      'a2',
      'a2x',
      'b',
      'b1',
    ]);
  });

  it("doesn't show a team below a closed card, even if the team itself is open", () => {
    expect(visibleNodes(tree, open('ceo', 'a2'))).toEqual(['ceo', 'a', 'b']);
  });
});

describe('nearestVisible', () => {
  it('is the person when showing, otherwise the closed card hiding them', () => {
    expect(nearestVisible(tree, 'a2x', open('ceo', 'a', 'a2'))).toBe('a2x');
    expect(nearestVisible(tree, 'a2x', open('ceo'))).toBe('a');
    expect(nearestVisible(tree, 'a2x', open())).toBe('ceo');
    expect(nearestVisible(tree, 'nobody', open())).toBeUndefined();
  });
});

describe('treeKeyAction', () => {
  const expanded = open('ceo', 'a');
  const visible = visibleNodes(tree, expanded); // ceo, a, a1, a2, b
  const press = (focusedId: string, key: string, state = expanded) =>
    treeKeyAction(tree, state, visibleNodes(tree, state), focusedId, key);

  it('moves down and up through the visible cards in reading order', () => {
    expect(visible).toEqual(['ceo', 'a', 'a1', 'a2', 'b']);
    expect(press('a2', 'ArrowDown')).toEqual({ type: 'focus', id: 'b' });
    expect(press('b', 'ArrowUp')).toEqual({ type: 'focus', id: 'a2' });
    expect(press('b', 'ArrowDown')).toBeNull();
    expect(press('ceo', 'ArrowUp')).toBeNull();
  });

  it('→ opens a closed card, moves into an open one, and does nothing without a team', () => {
    expect(press('a2', 'ArrowRight')).toEqual({ type: 'expand', id: 'a2' });
    expect(press('a', 'ArrowRight')).toEqual({ type: 'focus', id: 'a1' });
    expect(press('a1', 'ArrowRight')).toBeNull();
  });

  it('← closes an open card, otherwise moves to the manager', () => {
    expect(press('a', 'ArrowLeft')).toEqual({ type: 'collapse', id: 'a' });
    expect(press('a2', 'ArrowLeft')).toEqual({ type: 'focus', id: 'a' });
    expect(press('a1', 'ArrowLeft')).toEqual({ type: 'focus', id: 'a' });
    expect(press('ceo', 'ArrowLeft', open())).toBeNull();
  });

  it('Home and End go to the first and last visible card', () => {
    expect(press('a2', 'Home')).toEqual({ type: 'focus', id: 'ceo' });
    expect(press('a2', 'End')).toEqual({ type: 'focus', id: 'b' });
  });

  it('Enter and Space select the focused card', () => {
    expect(press('a1', 'Enter')).toEqual({ type: 'select', id: 'a1' });
    expect(press('a1', ' ')).toEqual({ type: 'select', id: 'a1' });
  });

  it('* opens every closed sibling that has a team', () => {
    expect(press('a', '*', open('ceo'))).toEqual({ type: 'expandMany', ids: ['a', 'b'] });
    expect(press('b', '*', open('ceo', 'a'))).toEqual({ type: 'expandMany', ids: ['b'] });
    expect(press('a1', '*')).toEqual({ type: 'expandMany', ids: ['a2'] });
    expect(press('a', '*', open('ceo', 'a', 'b'))).toBeNull();
  });

  it('ignores other keys', () => {
    expect(press('a', 'x')).toBeNull();
    expect(press('a', 'Tab')).toBeNull();
  });
});
