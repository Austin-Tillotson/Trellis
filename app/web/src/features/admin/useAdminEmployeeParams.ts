import { useSearchParams } from 'react-router';
import type { AdminEmployeeStatusFilter } from '../../gql/graphql';

/** The admin list's filters as they appear in the URL. */
export type AdminEmployeeParams = {
  /** The search box's text, as typed; `undefined` when blank. */
  q: string | undefined;
  /** Which employees: `ACTIVE` when the URL doesn't say. */
  status: AdminEmployeeStatusFilter;
  /** A department's slug, e.g. `people-ops`; `undefined` when not set. */
  department: string | undefined;
};

/** The URL's spelling of each status (`?status=deactivated`). Active is the default, left out. */
export const STATUS_PARAM: Readonly<Record<AdminEmployeeStatusFilter, string>> = {
  ACTIVE: 'active',
  DEACTIVATED: 'deactivated',
  ALL: 'all',
};

/** Longest search kept from the URL; the API takes 100 characters. */
const MAX_SEARCH_LENGTH = 100;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Reads the filters from URL search params. Hand-edited or stale URLs are expected, so anything
 * that can't be a valid value counts as not set: a blank search, an unknown status, a department
 * that isn't slug-shaped. A long search is cut to what the API accepts.
 */
export function parseAdminEmployeeParams(params: URLSearchParams): AdminEmployeeParams {
  const q = params.get('q');
  const statusParam = params.get('status');
  const status = (Object.keys(STATUS_PARAM) as AdminEmployeeStatusFilter[]).find(
    (key) => STATUS_PARAM[key] === statusParam,
  );
  const department = params.get('department');
  return {
    q: q === null || q.trim() === '' ? undefined : q.slice(0, MAX_SEARCH_LENGTH),
    status: status ?? 'ACTIVE',
    department: department && SLUG.test(department) ? department : undefined,
  };
}

export type AdminEmployeeParamsState = AdminEmployeeParams & {
  /** Sets the search text, replacing the history entry so typing leaves no Back step per letter. */
  setSearch: (q: string) => void;
  /** Sets the status, as a new history entry so Back undoes it. */
  setStatus: (status: AdminEmployeeStatusFilter) => void;
  /** Sets or (with `''`) clears the department, as a new history entry. */
  setDepartment: (slug: string) => void;
  /** Back to the default view (active employees, no search or department), as a new entry. */
  clearAll: () => void;
};

/**
 * The admin list's filters, kept in the URL (`?q=`, `?status=`, `?department=`) so Back, refresh
 * and shared links show the same view, as in the directory (2.1.7).
 */
export function useAdminEmployeeParams(): AdminEmployeeParamsState {
  const [searchParams, setSearchParams] = useSearchParams();

  function update(key: string, value: string, replace: boolean) {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value === '') next.delete(key);
        else next.set(key, value);
        return next;
      },
      { replace, preventScrollReset: true },
    );
  }

  return {
    ...parseAdminEmployeeParams(searchParams),
    setSearch: (q) => update('q', q, true),
    setStatus: (status) => update('status', status === 'ACTIVE' ? '' : STATUS_PARAM[status], false),
    setDepartment: (slug) => update('department', slug, false),
    clearAll: () =>
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          for (const key of ['q', 'status', 'department']) next.delete(key);
          return next;
        },
        { preventScrollReset: true },
      ),
  };
}
