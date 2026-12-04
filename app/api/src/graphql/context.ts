// Per-request GraphQL context. Empty for now: 1.3 adds the database, 1.10 the viewer and loaders.
export type GraphQLContext = Record<string, never>;

export function buildContext(): Promise<GraphQLContext> {
  return Promise.resolve({});
}
