import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { createMemoryRouter, RouterProvider, useLocation, useNavigationType } from 'react-router';
import { describe, expect, it } from 'vitest';
import { parseDirectoryParams, useDirectoryParams } from './useDirectoryParams';

const SKILL_ID = '33333333-3333-4333-8333-333333333333';

function parse(search: string) {
  return parseDirectoryParams(new URLSearchParams(search));
}

describe('parseDirectoryParams', () => {
  it('reads every filter', () => {
    expect(
      parse(`q=graph&department=people-ops&location=Remote%20·%20Austin&skill=${SKILL_ID}`),
    ).toEqual({
      q: 'graph',
      department: 'people-ops',
      location: 'Remote · Austin',
      skill: SKILL_ID,
    });
  });

  it('treats a missing or blank value as not set', () => {
    expect(parse('')).toEqual({
      q: undefined,
      department: undefined,
      location: undefined,
      skill: undefined,
    });
    expect(parse('q=%20%20&department=&location=%20&skill=')).toEqual(parse(''));
  });

  it('keeps the search as typed, but no longer than the API accepts', () => {
    expect(parse('q=%20graph%20').q).toBe(' graph ');
    expect(parse(`q=${'a'.repeat(150)}`).q).toHaveLength(100);
  });

  it.each([
    ['department', 'Engineering'],
    ['department', 'people ops'],
    ['department', '-engineering'],
    ['department', "eng';drop"],
    ['skill', '123'],
    ['skill', 'graphql'],
    ['skill', `${SKILL_ID}x`],
    ['location', 'x'.repeat(101)],
  ])('ignores junk: %s=%s', (key, value) => {
    expect(parse(new URLSearchParams({ [key]: value }).toString())[key as 'skill']).toBeUndefined();
  });

  it('trims a location, and takes the first of repeated keys', () => {
    expect(parse('location=%20Denver%20').location).toBe('Denver');
    expect(parse('department=design&department=sales').department).toBe('design');
  });
});

/** Runs the hook at `url`, also reporting the location and how it was last changed. */
function renderAt(url: string) {
  let router: ReturnType<typeof createMemoryRouter> | undefined;
  const wrapper = ({ children }: { children: ReactNode }) => {
    router ??= createMemoryRouter([{ path: '/employees/:employeeId?', element: children }], {
      initialEntries: [url],
    });
    return <RouterProvider router={router} />;
  };
  const result = renderHook(
    () => ({ ...useDirectoryParams(), location: useLocation(), type: useNavigationType() }),
    { wrapper },
  );
  return result;
}

describe('useDirectoryParams', () => {
  it('replaces the history entry for typing, and keeps the open profile', () => {
    const { result } = renderAt('/employees/abc?department=design');
    act(() => result.current.setSearch('gr'));
    expect(result.current.location.pathname).toBe('/employees/abc');
    expect(result.current.location.search).toBe('?department=design&q=gr');
    expect(result.current.type).toBe('REPLACE');

    act(() => result.current.setSearch(''));
    expect(result.current.location.search).toBe('?department=design');
  });

  it('adds a history entry for a select, and clears it with an empty value', () => {
    const { result } = renderAt('/employees?q=graph');
    act(() => result.current.setFilter('skill', SKILL_ID));
    expect(result.current.skill).toBe(SKILL_ID);
    expect(result.current.type).toBe('PUSH');

    act(() => result.current.setFilter('skill', ''));
    expect(result.current.location.search).toBe('?q=graph');
  });

  it('clears the search and every filter, leaving other params alone', () => {
    const { result } = renderAt(
      `/employees?q=graph&department=design&location=Denver&skill=${SKILL_ID}&tab=list`,
    );
    act(() => result.current.clearAll());
    expect(result.current.location.search).toBe('?tab=list');
    expect(result.current.type).toBe('PUSH');
  });
});
