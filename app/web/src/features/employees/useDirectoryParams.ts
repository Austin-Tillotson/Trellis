import { useSearchParams } from 'react-router';

/** The directory's filters as they appear in the URL. Each is `undefined` when not set. */
export type DirectoryParams = {
  /** The search box's text, as typed (spaces kept, so typing feels normal). */
  q: string | undefined;
  /** A department's slug, e.g. `people-ops`. */
  department: string | undefined;
  /** A location's name, e.g. `Denver`. */
  location: string | undefined;
  /** A skill's ID. */
  skill: string | undefined;
};

/** The filters chosen with a select. */
export type SelectFilterKey = 'department' | 'location' | 'skill';

export const SELECT_FILTER_KEYS: readonly SelectFilterKey[] = ['department', 'location', 'skill'];

/** Longest value kept from the URL; the API takes 100 characters for search and location. */
const MAX_PARAM_LENGTH = 100;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Reads the filters from URL search params. Hand-edited or stale URLs are expected, so anything
 * that can't be a valid value is treated as not set: a blank value, a department that isn't
 * slug-shaped, a skill that isn't an ID, or text longer than the API accepts (`q` is cut to that
 * length instead, since it's just text). When a key appears twice, the first one wins.
 */
export function parseDirectoryParams(params: URLSearchParams): DirectoryParams {
  const text = (key: string) => {
    const value = params.get(key);
    return value === null || value.trim() === '' ? undefined : value;
  };
  const department = text('department');
  const location = text('location')?.trim();
  const skill = text('skill');
  return {
    q: text('q')?.slice(0, MAX_PARAM_LENGTH),
    department: department && SLUG.test(department) ? department : undefined,
    location: location && location.length <= MAX_PARAM_LENGTH ? location : undefined,
    skill: skill && UUID.test(skill) ? skill : undefined,
  };
}

export type DirectoryParamsState = DirectoryParams & {
  /**
   * Sets the search text. Replaces the history entry, so typing a word doesn't leave one Back
   * step per letter.
   */
  setSearch: (q: string) => void;
  /** Sets or (with `''`) clears one select's filter, as a new history entry so Back undoes it. */
  setFilter: (key: SelectFilterKey, value: string) => void;
  /** Clears the search and every filter, as a new history entry. */
  clearAll: () => void;
};

/**
 * The directory's filters, kept in the URL's search params so Back, refresh and shared links all
 * show the same view. The path (and so the open profile) is left alone.
 */
export function useDirectoryParams(): DirectoryParamsState {
  const [searchParams, setSearchParams] = useSearchParams();

  function update(change: (next: URLSearchParams) => void, replace: boolean) {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        change(next);
        return next;
      },
      { replace, preventScrollReset: true },
    );
  }

  function setOrDelete(params: URLSearchParams, key: string, value: string) {
    if (value === '') params.delete(key);
    else params.set(key, value);
  }

  return {
    ...parseDirectoryParams(searchParams),
    setSearch: (q) => update((next) => setOrDelete(next, 'q', q), true),
    setFilter: (key, value) => update((next) => setOrDelete(next, key, value), false),
    clearAll: () =>
      update((next) => {
        for (const key of ['q', ...SELECT_FILTER_KEYS]) next.delete(key);
      }, false),
  };
}
