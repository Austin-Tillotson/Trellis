import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { buildOrgTree } from './orgTreeModel';
import { useOrgExpansion } from './useOrgExpansion';

//     ceo
//     ├─ a
//     │  ├─ a1
//     │  └─ a2
//     │     └─ a2x
//     └─ b
//        └─ b1
const tree = buildOrgTree([
  { id: 'ceo', managerId: null },
  { id: 'a', managerId: 'ceo' },
  { id: 'a1', managerId: 'a' },
  { id: 'a2', managerId: 'a' },
  { id: 'a2x', managerId: 'a2' },
  { id: 'b', managerId: 'ceo' },
  { id: 'b1', managerId: 'b' },
]);

function setup(viewerId: string | undefined, selectedId?: string) {
  return renderHook(({ selected }) => useOrgExpansion(tree, viewerId, selected), {
    initialProps: { selected: selectedId },
  });
}

const sorted = (set: ReadonlySet<string>) => [...set].sort();

describe('useOrgExpansion', () => {
  it("starts with the viewer's path open, and the viewer's own team", () => {
    expect(sorted(setup('a').result.current.expanded)).toEqual(['a', 'ceo']);
    expect(sorted(setup('a2x').result.current.expanded)).toEqual(['a', 'a2', 'a2x', 'ceo']);
    expect(sorted(setup(undefined).result.current.expanded)).toEqual([]);
  });

  it('also opens the path to someone selected from the start, but not their team', () => {
    expect(sorted(setup('b', 'a2x').result.current.expanded)).toEqual(['a', 'a2', 'b', 'ceo']);
  });

  it('opens the path to each newly selected person, keeping what was open', () => {
    const { result, rerender } = setup('b');
    act(() => result.current.collapse('ceo'));
    rerender({ selected: 'a2x' });
    expect(sorted(result.current.expanded)).toEqual(['a', 'a2', 'b', 'ceo']);
  });

  it('toggles, expands and collapses one team', () => {
    const { result } = setup(undefined);
    act(() => result.current.toggle('ceo'));
    expect(sorted(result.current.expanded)).toEqual(['ceo']);
    act(() => result.current.expand('a'));
    act(() => result.current.toggle('ceo'));
    expect(sorted(result.current.expanded)).toEqual(['a']);
    act(() => result.current.collapse('a'));
    expect(sorted(result.current.expanded)).toEqual([]);
  });

  it('opens several teams, or the path to someone, without opening their team', () => {
    const { result } = setup(undefined);
    act(() => result.current.expandMany(['a', 'b']));
    expect(sorted(result.current.expanded)).toEqual(['a', 'b']);
    act(() => result.current.expandPathTo('a2x'));
    expect(sorted(result.current.expanded)).toEqual(['a', 'a2', 'b', 'ceo']);
  });

  it('keeps the same set when nothing new opens', () => {
    const { result } = setup('a');
    const before = result.current.expanded;
    act(() => result.current.expandPathTo('a1'));
    expect(result.current.expanded).toBe(before);
  });

  it('opens every team, or closes them all back to the top card', () => {
    const { result } = setup('a');
    act(() => result.current.expandAll());
    expect(sorted(result.current.expanded)).toEqual(['a', 'a2', 'b', 'ceo']);
    act(() => result.current.collapseAll());
    expect(sorted(result.current.expanded)).toEqual([]);
  });
});
