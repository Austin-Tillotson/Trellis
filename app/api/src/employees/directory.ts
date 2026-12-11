// The employee directory: search, filters and keyset pagination over active employees, sorted by
// last name, first name, then ID. No GraphQL here; the resolvers validate input with
// `directoryArgsSchema` and pass the result in.
import { and, asc, count, eq, ilike, inArray, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db/client';
import { employeeSkills, employees, skills, type EmployeeRow } from '../db/schema';
import { decodeCursor, encodeCursor, type DirectoryCursor } from './cursor';

export const DEFAULT_PAGE_SIZE = 25;
export const MAX_PAGE_SIZE = 100;
/** Shorter searches are ignored: one letter matches nearly everyone. */
export const MIN_SEARCH_LENGTH = 2;
export const MAX_SEARCH_LENGTH = 100;
/**
 * The most values one filter list may hold. Each becomes a bind parameter, and the real filters
 * offer far fewer (7 departments, about 40 skills), so this only stops oversized requests.
 */
export const MAX_FILTER_VALUES = 50;
export const MAX_LOCATION_LENGTH = 100;

/** A validated directory filter. An empty list means "any". */
export type DirectoryFilter = {
  /** Trimmed, whitespace collapsed, at least {@link MIN_SEARCH_LENGTH} characters; or `null`. */
  search: string | null;
  departmentIds: string[];
  locations: string[];
  skillIds: string[];
};

/** Which page to fetch: up to `first` rows after the `after` cursor (or from the start). */
export type DirectoryPage = {
  first: number;
  after: DirectoryCursor | null;
};

/** One page of the directory, plus the filter that made it (for `totalCount`). */
export type EmployeePage = {
  edges: { cursor: string; node: EmployeeRow }[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
  filter: DirectoryFilter;
};

/**
 * Optional list arguments: `null`, missing or `[]` all mean "no filter". At most
 * {@link MAX_FILTER_VALUES} values, counted before duplicates are removed.
 *
 * @param item - The schema for one value.
 * @param noun - What the values are, plural, for the error message ("departments").
 */
const optionalList = <T extends z.ZodType<string>>(item: T, noun: string) =>
  z
    .array(item)
    .max(MAX_FILTER_VALUES, `Choose at most ${MAX_FILTER_VALUES} ${noun}.`)
    .nullish()
    .transform((list) => [...new Set(list ?? [])]);

const searchSchema = z
  .string()
  .nullish()
  .transform((value) => value?.trim().replace(/\s+/g, ' ') ?? '')
  .refine((value) => value.length <= MAX_SEARCH_LENGTH, {
    message: `Search must be at most ${MAX_SEARCH_LENGTH} characters.`,
  })
  .transform((value) => (value.length >= MIN_SEARCH_LENGTH ? value : null));

/**
 * The `employees(first, after, filter)` arguments, as sent by a client. Parsing gives a
 * {@link DirectoryPage} and {@link DirectoryFilter}; each problem is reported against its argument
 * (`first`, `after`, `filter.search`, ...).
 */
export const directoryArgsSchema = z.object({
  first: z
    .number()
    .int()
    .nullish()
    .transform((value) => value ?? DEFAULT_PAGE_SIZE)
    .refine((value) => value >= 1 && value <= MAX_PAGE_SIZE, {
      message: `"first" must be between 1 and ${MAX_PAGE_SIZE}.`,
    }),
  after: z
    .string()
    .nullish()
    .transform((value, ctx) => {
      if (value == null) return null;
      const cursor = decodeCursor(value);
      if (!cursor) {
        ctx.addIssue({ code: 'custom', message: 'Invalid cursor' });
        return z.NEVER;
      }
      return cursor;
    }),
  filter: z
    .object({
      search: searchSchema,
      departmentIds: optionalList(z.guid('Invalid department ID'), 'departments'),
      locations: optionalList(
        z
          .string()
          .max(MAX_LOCATION_LENGTH, `Location must be at most ${MAX_LOCATION_LENGTH} characters.`),
        'locations',
      ),
      skillIds: optionalList(z.guid('Invalid skill ID'), 'skills'),
    })
    .nullish()
    .transform(
      (filter): DirectoryFilter =>
        filter ?? { search: null, departmentIds: [], locations: [], skillIds: [] },
    ),
});

/** Escapes `%`, `_` and `\` so user text matches literally inside an ILIKE pattern. */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/**
 * The WHERE clause for a filter: active employees, AND across filter kinds, OR within one kind
 * (Engineering or Design, and Denver). Shared by the page and the count, so they always agree.
 */
function directoryWhere(filter: DirectoryFilter): SQL {
  const conditions: SQL[] = [eq(employees.isActive, true)];

  if (filter.search) {
    const pattern = `%${escapeLike(filter.search)}%`;
    conditions.push(
      or(
        // Full names, so "nina alv" matches; each also covers its parts.
        ilike(sql`${employees.firstName} || ' ' || ${employees.lastName}`, pattern),
        ilike(sql`${employees.preferredName} || ' ' || ${employees.lastName}`, pattern),
        ilike(employees.jobTitle, pattern),
        // EXISTS, so someone with two matching skills still appears once.
        sql`exists (
          select 1 from ${employeeSkills}
          inner join ${skills} on ${skills.id} = ${employeeSkills.skillId}
          where ${employeeSkills.employeeId} = ${employees.id} and ${ilike(skills.name, pattern)}
        )`,
      )!,
    );
  }
  if (filter.departmentIds.length > 0) {
    conditions.push(inArray(employees.departmentId, filter.departmentIds));
  }
  if (filter.locations.length > 0) {
    conditions.push(inArray(employees.location, filter.locations));
  }
  if (filter.skillIds.length > 0) {
    conditions.push(sql`exists (
      select 1 from ${employeeSkills}
      where ${employeeSkills.employeeId} = ${employees.id}
        and ${inArray(employeeSkills.skillId, filter.skillIds)}
    )`);
  }
  return and(...conditions)!;
}

/**
 * One page of the directory.
 *
 * Fetches `first + 1` rows: the extra row only tells us there's another page. The next page
 * starts after the cursor with a row comparison on (last_name, first_name, id), which matches the
 * sort order exactly and uses `employees_directory_sort_idx`.
 *
 * @param db - The database.
 * @param filter - A validated filter (from {@link directoryArgsSchema}).
 * @param page - How many rows, and the cursor to start after.
 */
export async function findEmployees(
  db: Db,
  filter: DirectoryFilter,
  page: DirectoryPage,
): Promise<EmployeePage> {
  const where = page.after
    ? and(
        directoryWhere(filter),
        sql`(${employees.lastName}, ${employees.firstName}, ${employees.id}) >
            (${page.after.lastName}, ${page.after.firstName}, ${page.after.id}::uuid)`,
      )
    : directoryWhere(filter);

  const rows = await db
    .select()
    .from(employees)
    .where(where)
    .orderBy(asc(employees.lastName), asc(employees.firstName), asc(employees.id))
    .limit(page.first + 1);

  const nodes = rows.slice(0, page.first);
  const edges = nodes.map((node) => ({ cursor: encodeCursor(node), node }));
  return {
    edges,
    pageInfo: { hasNextPage: rows.length > page.first, endCursor: edges.at(-1)?.cursor ?? null },
    filter,
  };
}

/** How many active employees match a filter, across all pages. */
export async function countEmployees(db: Db, filter: DirectoryFilter): Promise<number> {
  const [row] = await db.select({ total: count() }).from(employees).where(directoryWhere(filter));
  return row?.total ?? 0;
}
