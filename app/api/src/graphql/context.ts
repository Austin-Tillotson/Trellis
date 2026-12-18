// Per-request GraphQL context, passed to every resolver as its third argument.
import { and, eq } from 'drizzle-orm';
import { GraphQLError } from 'graphql';
import type { Claims } from '../auth/claims';
import { getDb, type Db } from '../db/client';
import { employees, type EmployeeRow } from '../db/schema';
import { createLoaders, type Loaders } from './loaders';

export type GraphQLContext = {
  readonly db: Db;
  /** The signed-in employee. Every GraphQL request has one. */
  readonly viewer: EmployeeRow;
  readonly loaders: Loaders;
};

/**
 * The error for a request with no valid token, or a token for someone who isn't an active
 * employee. It's sent with HTTP status 401, so the web app signs the visitor out.
 */
export function unauthenticated(): GraphQLError {
  return new GraphQLError('You must be signed in.', {
    extensions: { code: 'UNAUTHENTICATED', http: { status: 401 } },
  });
}

/**
 * Builds the context for one GraphQL request: finds the signed-in employee from the token's
 * `username` (matching `auth_username`, active employees only) and creates the request's
 * DataLoaders, with the viewer already in `employeeById`.
 *
 * @param claims - The verified token claims, or `null` if the request had no valid token.
 * @param db - The database. The shared one by default (opened only once there are claims to look
 *   up); tests pass their own.
 * @throws A GraphQL `UNAUTHENTICATED` error (HTTP 401) if there are no claims or no matching
 *   active employee.
 */
export async function buildContext(claims: Claims | null, db?: Db): Promise<GraphQLContext> {
  // Before touching the database, so a request without a token never opens a connection.
  if (!claims) throw unauthenticated();
  db ??= getDb();
  const [viewer] = await db
    .select()
    .from(employees)
    .where(and(eq(employees.authUsername, claims.username), eq(employees.isActive, true)));
  if (!viewer) throw unauthenticated();
  const loaders = createLoaders(db, viewer.id);
  // Already loaded, so a request that reaches the viewer through a relationship (a report's
  // manager, or the author of their own post) doesn't fetch the row again.
  loaders.employeeById.prime(viewer.id, viewer);
  loaders.anyEmployeeById.prime(viewer.id, viewer);
  return { db, viewer, loaders };
}
