import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDebouncedValue } from './useDebouncedValue';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('useDebouncedValue', () => {
  it('starts with the value, then follows it once it stops changing', () => {
    const { result, rerender } = renderHook(({ value }) => useDebouncedValue(value, 250), {
      initialProps: { value: 'g' },
    });
    expect(result.current).toBe('g');

    rerender({ value: 'gr' });
    act(() => {
      vi.advanceTimersByTime(200);
    });
    rerender({ value: 'gra' });
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(result.current).toBe('g'); // still typing

    act(() => {
      vi.advanceTimersByTime(50);
    });
    expect(result.current).toBe('gra');
  });

  it('passes values marked immediate straight through, and debounces from them', () => {
    const immediate = (value: string) => value === '';
    const { result, rerender } = renderHook(
      ({ value }) => useDebouncedValue(value, 250, { immediate }),
      { initialProps: { value: 'graph' } },
    );

    rerender({ value: '' });
    expect(result.current).toBe(''); // no wait for a cleared search

    // Typing again soon after: the old text doesn't come back while waiting.
    rerender({ value: 'n' });
    expect(result.current).toBe('');
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(result.current).toBe('n');
  });
});
