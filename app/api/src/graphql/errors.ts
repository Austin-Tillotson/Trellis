// Turning invalid client input into the GraphQL error the web app expects.
import { GraphQLError } from 'graphql';
import type { z } from 'zod';

/** Messages keyed by the input path they belong to, e.g. `{ "filter.search": "..." }`. */
export type FieldErrors = Record<string, string>;

/**
 * A `BAD_USER_INPUT` error: the request was understood but its input isn't acceptable.
 *
 * @param message - Shown when there's nowhere more specific to show it.
 * @param fieldErrors - One message per input field, so a form can show each under its field.
 */
export function badUserInput(message: string, fieldErrors: FieldErrors = {}): GraphQLError {
  return new GraphQLError(message, { extensions: { code: 'BAD_USER_INPUT', fieldErrors } });
}

/**
 * Parses resolver input with a zod schema.
 *
 * @returns The parsed (and transformed) value.
 * @throws A {@link badUserInput} error whose message is the first problem, and whose
 *   `fieldErrors` holds the first problem for each field (paths joined with dots).
 */
export function parseInput<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;

  const fieldErrors: FieldErrors = {};
  for (const issue of result.error.issues) {
    const field = issue.path.join('.');
    fieldErrors[field] ??= issue.message;
  }
  throw badUserInput(result.error.issues[0]?.message ?? 'Invalid input.', fieldErrors);
}

/**
 * A `NOT_FOUND` error: there's nothing with that ID that the viewer may act on. Also used when
 * something exists but isn't the viewer's, so the error never reveals that it exists.
 */
export function notFound(message: string): GraphQLError {
  return new GraphQLError(message, { extensions: { code: 'NOT_FOUND' } });
}

/**
 * A `FORBIDDEN` error: the viewer is signed in but may not see or do this. Used where hiding the
 * thing behind `null` isn't possible (a non-null field).
 */
export function forbidden(message: string): GraphQLError {
  return new GraphQLError(message, { extensions: { code: 'FORBIDDEN' } });
}

/**
 * A `CONFLICT` error: the request was valid, but the thing has changed since the viewer saw it
 * (it was already decided, say). Refetching shows the current state.
 */
export function conflict(message: string): GraphQLError {
  return new GraphQLError(message, { extensions: { code: 'CONFLICT' } });
}
