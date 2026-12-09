// Role checks for resolvers. Roles come from the employee's database row (`ctx.viewer.role`), not
// from Cognito, so changing someone's role is a database update.
import { GraphQLError } from 'graphql';
import type { Role } from '../generated/resolvers-types';
import type { GraphQLContext } from '../graphql/context';

type ViewerContext = Pick<GraphQLContext, 'viewer'>;

/**
 * Lets the request continue only if the signed-in employee has one of `roles`.
 *
 * @param ctx - The resolver context.
 * @param roles - The roles that are allowed.
 * @throws A GraphQL `FORBIDDEN` error otherwise.
 */
export function requireAnyRole(ctx: ViewerContext, roles: readonly Role[]): void {
  if (!roles.includes(ctx.viewer.role)) {
    throw new GraphQLError('You don’t have permission to do that.', {
      extensions: { code: 'FORBIDDEN' },
    });
  }
}

/**
 * Lets the request continue only if the signed-in employee has `role`.
 *
 * @param ctx - The resolver context.
 * @param role - The required role, e.g. `'ADMIN'`.
 * @throws A GraphQL `FORBIDDEN` error otherwise.
 */
export function requireRole(ctx: ViewerContext, role: Role): void {
  requireAnyRole(ctx, [role]);
}
