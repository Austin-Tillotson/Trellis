import { describe, expect, it } from 'vitest';
import { clearLabel, nextHighlight, resultsMessage } from './comboboxHelpers';

describe('nextHighlight', () => {
  it('moves down from nothing to the first option, then on, wrapping at the end', () => {
    expect(nextHighlight(-1, 3, 'ArrowDown')).toBe(0);
    expect(nextHighlight(0, 3, 'ArrowDown')).toBe(1);
    expect(nextHighlight(2, 3, 'ArrowDown')).toBe(0);
  });

  it('moves up from nothing to the last option, then back, wrapping at the start', () => {
    expect(nextHighlight(-1, 3, 'ArrowUp')).toBe(2);
    expect(nextHighlight(2, 3, 'ArrowUp')).toBe(1);
    expect(nextHighlight(0, 3, 'ArrowUp')).toBe(2);
  });

  it('starts again when the list shrank under the highlight, and has nothing for an empty list', () => {
    expect(nextHighlight(5, 3, 'ArrowDown')).toBe(0);
    expect(nextHighlight(5, 3, 'ArrowUp')).toBe(2);
    expect(nextHighlight(-1, 0, 'ArrowDown')).toBe(-1);
    expect(nextHighlight(0, 0, 'ArrowUp')).toBe(-1);
  });
});

describe('resultsMessage', () => {
  it('says how many, or that the list is loading', () => {
    expect(resultsMessage(0, true)).toBe('Loading…');
    expect(resultsMessage(0, false)).toBe('No results');
    expect(resultsMessage(1, false)).toBe('1 result');
    expect(resultsMessage(5, false)).toBe('5 results');
  });
});

describe('clearLabel', () => {
  it('names what the button clears', () => {
    expect(clearLabel('Manager')).toBe('Clear manager');
    expect(clearLabel('New manager for their reports')).toBe('Clear new manager for their reports');
  });
});
