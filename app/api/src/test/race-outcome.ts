// Describes how two concurrent submissions turned out, for the race tests' assertion messages, so
// a rare failure in the log says what was saved and exactly why the other one was rejected.
import { GraphQLError } from 'graphql';

/**
 * One rejection, in full: a GraphQL error's code, message and field errors ("rejected
 * BAD_USER_INPUT: Check the request. {"startDate":"…"}"), a driver error's name, SQLSTATE and
 * message ("rejected DatabaseError (40P01): deadlock detected"), or anything else as a string.
 */
export function describeRejection(reason: unknown): string {
  if (reason instanceof GraphQLError) {
    const { code, fieldErrors } = reason.extensions;
    const fields = fieldErrors === undefined ? '' : ` ${JSON.stringify(fieldErrors)}`;
    return `rejected ${String(code)}: ${reason.message}${fields}`;
  }
  if (reason instanceof Error) {
    // pg errors carry their SQLSTATE as a string `code`, e.g. 40P01 for a deadlock.
    const { code } = reason as Error & { code?: unknown };
    const sqlState = typeof code === 'string' ? ` (${code})` : '';
    return `rejected ${reason.name}${sqlState}: ${reason.message}`;
  }
  return `rejected: ${String(reason)}`;
}

/**
 * Every outcome, in the order the submissions were started: "1: saved VACATION 2027-02-15 –
 * 2027-02-15; 2: rejected BAD_USER_INPUT: …". `describeValue` says what a success saved.
 */
export function describeOutcomes<T>(
  results: readonly PromiseSettledResult<T>[],
  describeValue: (value: T) => string,
): string {
  return results
    .map(
      (result, index) =>
        `${index + 1}: ${
          result.status === 'fulfilled'
            ? `saved ${describeValue(result.value)}`
            : describeRejection(result.reason)
        }`,
    )
    .join('; ');
}
