// Per-request GraphQL context, passed to every resolver as its third argument.
// 1.10 adds the signed-in viewer and DataLoaders.
import { getDb, type Db } from '../db/client';

export type GraphQLContext = {
  readonly db: Db;
};

/**
 * The context for one request. `db` is a getter on the class, so the database is only opened when
 * a resolver first reads `ctx.db`: queries that don't need it (such as `health`) work without a
 * `DATABASE_URL`. It lives on the prototype because Apollo copies the context object, and a copy
 * keeps the prototype but would read (and so trigger) an own getter.
 */
class RequestContext implements GraphQLContext {
  get db(): Db {
    return getDb();
  }
}

/** Builds the context for one GraphQL request. */
export function buildContext(): Promise<GraphQLContext> {
  return Promise.resolve(new RequestContext());
}
