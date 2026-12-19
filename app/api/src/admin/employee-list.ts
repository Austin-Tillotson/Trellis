// The admin employee list, the manager picker's candidates and the editor's options: every
// employee, active or not, with search, a status filter and the directory's keyset pagination
// (last name, first name, ID). No GraphQL here; the resolvers check the viewer is an admin, then
// validate input with the schemas below and pass the result in.
import { and, asc, count, eq, ilike, inArray, not, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db/client';
import { departments, employees, type DepartmentRow, type EmployeeRow } from '../db/schema';
import { decodeCursor, encodeCursor, type DirectoryCursor } from '../employees/cursor';
import { escapeLike, MAX_SEARCH_LENGTH } from '../employees/directory';
import { selfAndEveryoneBelow } from '../employees/reporting-chain';

export const DEFAULT_ADMIN_PAGE_SIZE = 25;
export const MAX_ADMIN_PAGE_SIZE = 50;
export const DEFAULT_CANDIDATES = 10;
export const MAX_CANDIDATES = 20;

export type AdminStatusFilter = 'ACTIVE' | 'DEACTIVATED' | 'ALL';

/** A validated admin list filter. */
export type AdminEmployeeFilter = {
  /** Trimmed, whitespace collapsed; `null` when blank. Unlike the directory, one letter searches. */
  search: string | null;
  status: AdminStatusFilter;
  departmentId: string | null;
};

/** One page of the admin list, plus the filter that made it (for the counts). */
export type AdminEmployeePage = {
  edges: { cursor: string; node: EmployeeRow }[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
  filter: AdminEmployeeFilter;
};

/** How many employees match a search and department, by status. */
export type AdminStatusCounts = { active: number; deactivated: number; all: number };

/** Optional search text: trimmed, inner whitespace collapsed, blank is `null`. */
const searchSchema = z
  .string()
  .nullish()
  .transform((value) => value?.trim().replace(/\s+/g, ' ') ?? '')
  .refine((value) => value.length <= MAX_SEARCH_LENGTH, {
    message: `Search must be at most ${MAX_SEARCH_LENGTH} characters.`,
  })
  .transform((value) => (value.length > 0 ? value : null));

/** `first`, defaulting to `fallback` when missing or null, between 1 and `max`. */
const firstSchema = (fallback: number, max: number) =>
  z
    .number()
    .int()
    .nullish()
    .transform((value) => value ?? fallback)
    .refine((value) => value >= 1 && value <= max, {
      message: `"first" must be between 1 and ${max}.`,
    });

/**
 * The `adminEmployees(filter, first, after)` arguments. Parsing gives the page and an
 * {@link AdminEmployeeFilter}; each problem is reported against its argument (`first`, `after`,
 * `filter.search`, ...).
 */
export const adminListArgsSchema = z.object({
  first: firstSchema(DEFAULT_ADMIN_PAGE_SIZE, MAX_ADMIN_PAGE_SIZE),
  after: z
    .string()
    .nullish()
    .transform((value, ctx): DirectoryCursor | null => {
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
      // GraphQL fills in ACTIVE when the field is left out; an explicit null means the same.
      status: z
        .enum(['ACTIVE', 'DEACTIVATED', 'ALL'])
        .nullish()
        .transform((value) => value ?? 'ACTIVE'),
      departmentId: z
        .guid('Invalid department ID')
        .nullish()
        .transform((value) => value ?? null),
    })
    .nullish()
    .transform(
      (filter): AdminEmployeeFilter =>
        filter ?? { search: null, status: 'ACTIVE', departmentId: null },
    ),
});

/** The `managerCandidates(search, forEmployeeId, first)` arguments. */
export const managerCandidatesArgsSchema = z.object({
  search: searchSchema,
  forEmployeeId: z
    .guid('Invalid employee ID')
    .nullish()
    .transform((value) => value ?? null),
  first: firstSchema(DEFAULT_CANDIDATES, MAX_CANDIDATES),
});

export type ManagerCandidatesArgs = z.output<typeof managerCandidatesArgsSchema>;

/** Name (with first or preferred name), email or job title contains `search`, any case. */
function searchMatches(search: string): SQL {
  const pattern = `%${escapeLike(search)}%`;
  return or(
    // Full names, so "nina alv" matches; each also covers its parts.
    ilike(sql`${employees.firstName} || ' ' || ${employees.lastName}`, pattern),
    ilike(sql`${employees.preferredName} || ' ' || ${employees.lastName}`, pattern),
    ilike(employees.email, pattern),
    ilike(employees.jobTitle, pattern),
  )!;
}

/** The search and department conditions: everything but status. */
function searchAndDepartment(filter: AdminEmployeeFilter): SQL[] {
  const conditions: SQL[] = [];
  if (filter.search) conditions.push(searchMatches(filter.search));
  if (filter.departmentId) conditions.push(eq(employees.departmentId, filter.departmentId));
  return conditions;
}

/** The WHERE clause for a filter. Shared by the page and `totalCount`, so they always agree. */
function adminWhere(filter: AdminEmployeeFilter): SQL | undefined {
  const conditions = searchAndDepartment(filter);
  if (filter.status === 'ACTIVE') conditions.push(eq(employees.isActive, true));
  if (filter.status === 'DEACTIVATED') conditions.push(eq(employees.isActive, false));
  return and(...conditions);
}

/** The directory's order: last name, first name, then ID. */
const DIRECTORY_ORDER = [asc(employees.lastName), asc(employees.firstName), asc(employees.id)];

/**
 * One page of the admin list, in the directory's order. Fetches `first + 1` rows: the extra one
 * only says there's another page. The next page starts after the cursor with the same row
 * comparison as the directory (2.1.4).
 *
 * @param db - The database.
 * @param filter - A validated filter (from {@link adminListArgsSchema}).
 * @param page - How many rows, and the cursor to start after.
 */
export async function findAdminEmployees(
  db: Db,
  filter: AdminEmployeeFilter,
  page: { first: number; after: DirectoryCursor | null },
): Promise<AdminEmployeePage> {
  const after = page.after
    ? sql`(${employees.lastName}, ${employees.firstName}, ${employees.id}) >
          (${page.after.lastName}, ${page.after.firstName}, ${page.after.id}::uuid)`
    : undefined;

  const rows = await db
    .select()
    .from(employees)
    .where(and(adminWhere(filter), after))
    .orderBy(...DIRECTORY_ORDER)
    .limit(page.first + 1);

  const nodes = rows.slice(0, page.first);
  const edges = nodes.map((node) => ({ cursor: encodeCursor(node), node }));
  return {
    edges,
    pageInfo: { hasNextPage: rows.length > page.first, endCursor: edges.at(-1)?.cursor ?? null },
    filter,
  };
}

/** How many employees match the whole filter, status included, across all pages. */
export async function countAdminEmployees(db: Db, filter: AdminEmployeeFilter): Promise<number> {
  const [row] = await db.select({ total: count() }).from(employees).where(adminWhere(filter));
  return row?.total ?? 0;
}

/**
 * How many employees match the filter's search and department, by status (its own status is
 * ignored). One query, counting each status with `count(*) FILTER (WHERE ...)`.
 */
export async function countAdminEmployeesByStatus(
  db: Db,
  filter: AdminEmployeeFilter,
): Promise<AdminStatusCounts> {
  const [row] = await db
    .select({
      active: sql<number>`count(*) filter (where ${employees.isActive})::int`,
      deactivated: sql<number>`count(*) filter (where not ${employees.isActive})::int`,
      all: sql<number>`count(*)::int`,
    })
    .from(employees)
    .where(and(...searchAndDepartment(filter)));
  return row ?? { active: 0, deactivated: 0, all: 0 };
}

/**
 * Who may be chosen as someone's manager: active managers and admins, matching the search, in
 * the directory's order. With `forEmployeeId`, leaves out that employee and everyone below them,
 * directly or not, active or not ({@link selfAndEveryoneBelow}), so no choice makes a loop. One
 * query.
 *
 * @param db - The database.
 * @param args - Validated arguments (from {@link managerCandidatesArgsSchema}). An unknown
 *   `forEmployeeId` leaves nobody out.
 */
export function findManagerCandidates(db: Db, args: ManagerCandidatesArgs): Promise<EmployeeRow[]> {
  const conditions: SQL[] = [
    eq(employees.isActive, true),
    inArray(employees.role, ['MANAGER', 'ADMIN']),
  ];
  if (args.search) conditions.push(searchMatches(args.search));
  if (args.forEmployeeId) {
    conditions.push(not(sql`${employees.id} IN ${selfAndEveryoneBelow(args.forEmployeeId)}`));
  }
  return db
    .select()
    .from(employees)
    .where(and(...conditions))
    .orderBy(...DIRECTORY_ORDER)
    .limit(args.first);
}

/** What the employee editor offers. */
export type AdminFormOptions = { departments: DepartmentRow[]; locations: string[] };

/**
 * Every department, sorted by name, and the locations active employees have, sorted, for the
 * editor's suggestions. Two small queries, in parallel.
 */
export async function getAdminFormOptions(db: Db): Promise<AdminFormOptions> {
  const [departmentRows, locationRows] = await Promise.all([
    db.select().from(departments).orderBy(asc(departments.name)),
    db
      .selectDistinct({ location: employees.location })
      .from(employees)
      .where(eq(employees.isActive, true))
      .orderBy(asc(employees.location)),
  ]);
  return { departments: departmentRows, locations: locationRows.map((row) => row.location) };
}
