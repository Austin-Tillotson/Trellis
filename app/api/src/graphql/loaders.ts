// DataLoaders batch the lookups resolvers make during one request. Without them, listing 50
// employees with their departments runs 50 department queries; with them it runs one.
import DataLoader from 'dataloader';
import { inArray } from 'drizzle-orm';
import type { Db } from '../db/client';
import { departments, type DepartmentRow } from '../db/schema';

/**
 * Creates a fresh set of loaders. Make one set per request, so cached rows never leak between
 * requests or users.
 *
 * @param db - The database to load from.
 */
export function createLoaders(db: Db) {
  return {
    /** Departments by ID. Fails the lookup (not the whole batch) for an ID that doesn't exist. */
    departmentById: new DataLoader<string, DepartmentRow>(async (ids) => {
      const rows = await db
        .select()
        .from(departments)
        .where(inArray(departments.id, [...ids]));
      const byId = new Map(rows.map((row) => [row.id, row]));
      return ids.map((id) => byId.get(id) ?? new Error(`Department ${id} not found`));
    }),
  };
}

export type Loaders = ReturnType<typeof createLoaders>;
