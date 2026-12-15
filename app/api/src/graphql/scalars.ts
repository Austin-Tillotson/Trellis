// Custom GraphQL scalars. Each one checks its values in both directions, so a bad value never
// reaches a resolver and a bad row never reaches a client unnoticed.
import { GraphQLError, GraphQLScalarType, Kind, print } from 'graphql';
import { isIsoDate } from '../time-off/company-date';

/** The error for an argument or variable that isn't a valid `Date`. */
function invalidDate(value: unknown): GraphQLError {
  return new GraphQLError(
    `Date must be a real calendar date written as YYYY-MM-DD; got ${JSON.stringify(value)}.`,
    { extensions: { code: 'BAD_USER_INPUT' } },
  );
}

/**
 * A calendar day with no time or time zone, written `YYYY-MM-DD` (`"2027-01-04"`). Impossible
 * dates (`"2027-02-30"`) and other formats (`"12/01/2026"`) are rejected with `BAD_USER_INPUT`.
 * Stays a string on both sides: Postgres `date` columns already come back as `YYYY-MM-DD`, and
 * codegen maps the scalar to `string` in the API and the web app.
 */
export const DateScalar = new GraphQLScalarType<string, string>({
  name: 'Date',
  description: 'A calendar day, written YYYY-MM-DD.',
  serialize(value) {
    // Our own data: a bad value here is a bug, so it fails loudly rather than reaching a client.
    if (typeof value !== 'string' || !isIsoDate(value)) {
      throw new GraphQLError(`Can't send ${JSON.stringify(value)} as a Date.`);
    }
    return value;
  },
  parseValue(value) {
    if (typeof value !== 'string' || !isIsoDate(value)) throw invalidDate(value);
    return value;
  },
  parseLiteral(ast) {
    // A non-string literal is reported as written (`20270104`), as a variable would be.
    if (ast.kind !== Kind.STRING || !isIsoDate(ast.value)) {
      throw invalidDate(ast.kind === Kind.STRING ? ast.value : print(ast));
    }
    return ast.value;
  },
});
