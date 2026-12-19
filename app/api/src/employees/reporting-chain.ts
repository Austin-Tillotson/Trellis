// Walking the reporting line with recursive SQL: upwards for the reporting chain (everyone above
// someone) and downwards for team size (everyone below). Each function answers a whole batch of
// IDs in one query, for the DataLoaders in graphql/loaders.ts.
//
// Bad data can't make these loop forever: the CYCLE clause stops a walk that reaches someone
// already on its path, and MAX_CHAIN_DEPTH caps how far any walk goes. The walk starts at the
// requested employee (depth 0, left out of the results), so a loop that comes back to them is
// caught there too, and nobody is ever counted in their own team.
//
// Admin (2.5) also needs someone's whole team as a subquery, for the manager rules: see
// `selfAndEveryoneBelow`.
import { sql, type SQL } from 'drizzle-orm';
import type { Db } from '../db/client';

/** The furthest either walk goes: 20 levels above or below. The seed has 4. */
export const MAX_CHAIN_DEPTH = 20;

/**
 * Each employee's active managers, nearest first: their manager, their manager's manager, up to
 * the CEO. The walk stops at the first inactive manager, so the chain matches what the org chart
 * shows (an employee under an inactive manager is drawn at the top level).
 *
 * @param db - The database.
 * @param ids - Employee IDs (valid UUIDs).
 * @returns One list of manager IDs per ID, in the order of `ids`; `[]` for the CEO or an
 *   unknown ID.
 */
export async function findReportingChains(db: Db, ids: readonly string[]): Promise<string[][]> {
  if (ids.length === 0) return [];
  const result = await db.execute<{ start_id: string; id: string }>(sql`
    WITH RECURSIVE chain (start_id, id, manager_id, depth) AS (
        SELECT e.id, e.id, e.manager_id, 0
        FROM employees e
        WHERE e.id = ANY(${sql.param([...ids])}::uuid[])
      UNION ALL
        SELECT c.start_id, m.id, m.manager_id, c.depth + 1
        FROM chain c JOIN employees m ON m.id = c.manager_id
        WHERE m.is_active AND c.depth < ${MAX_CHAIN_DEPTH}
    ) CYCLE id SET is_cycle USING path
    SELECT start_id, id FROM chain
    WHERE depth > 0 AND NOT is_cycle
    ORDER BY start_id, depth
  `);

  const chains = new Map<string, string[]>();
  for (const row of result.rows) {
    const chain = chains.get(row.start_id);
    if (chain) chain.push(row.id);
    else chains.set(row.start_id, [row.id]);
  }
  return ids.map((id) => chains.get(id) ?? []);
}

/**
 * How many active people are below each employee: direct and indirect reports. The walk doesn't
 * pass through an inactive manager, so their reports aren't counted (the chart shows them at the
 * top level instead).
 *
 * @param db - The database.
 * @param ids - Employee IDs (valid UUIDs).
 * @returns One count per ID, in the order of `ids`; 0 for someone with no reports or an unknown
 *   ID.
 */
export async function countTeamSizes(db: Db, ids: readonly string[]): Promise<number[]> {
  if (ids.length === 0) return [];
  const result = await db.execute<{ start_id: string; size: number }>(sql`
    WITH RECURSIVE team (start_id, id, depth) AS (
        SELECT e.id, e.id, 0
        FROM employees e
        WHERE e.id = ANY(${sql.param([...ids])}::uuid[])
      UNION ALL
        SELECT t.start_id, r.id, t.depth + 1
        FROM team t JOIN employees r ON r.manager_id = t.id
        WHERE r.is_active AND t.depth < ${MAX_CHAIN_DEPTH}
    ) CYCLE id SET is_cycle USING path
    SELECT start_id, count(*)::int AS size FROM team
    WHERE depth > 0 AND NOT is_cycle
    GROUP BY start_id
  `);

  const sizes = new Map(result.rows.map((row) => [row.start_id, row.size]));
  return ids.map((id) => sizes.get(id) ?? 0);
}

/**
 * A subquery giving `id` and everyone below them, directly or not, active or not: the people who
 * can't become their manager without making a loop. Walks through inactive people too (unlike
 * {@link countTeamSizes}), so a loop can't pass through a former employee.
 *
 * It has no depth cap: the CYCLE clause is what stops it, so it never stops early and misses
 * someone deep in the team. Use it inside a larger query, e.g. `id NOT IN (...)`.
 *
 * @param id - An employee ID (a valid UUID). An unknown ID gives just that ID, which matches
 *   nobody.
 */
export function selfAndEveryoneBelow(id: string): SQL {
  return sql`(
    WITH RECURSIVE team (id) AS (
        SELECT ${id}::uuid
      UNION ALL
        SELECT r.id FROM team t JOIN employees r ON r.manager_id = t.id
    ) CYCLE id SET is_cycle USING path
    SELECT id FROM team WHERE NOT is_cycle
  )`;
}
