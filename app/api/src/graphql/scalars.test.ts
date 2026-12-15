// The Date scalar: unit checks of each direction, and how a bad date reaches a client through
// Apollo, as an inline argument and as a variable.
import assert from 'node:assert';
import { Kind } from 'graphql';
import { describe, expect, it } from 'vitest';
import type { GraphQLContext } from './context';
import { DateScalar } from './scalars';
import { createApolloServer } from './server';

/** A context whose database throws if touched: a bad date must be rejected before any query. */
class NoDb {
  readonly viewer = { id: '00000000-0000-0000-0000-000000000000' };
  get db(): never {
    throw new Error('database should not be used');
  }
}

async function execute(query: string, variables?: Record<string, unknown>) {
  const response = await createApolloServer().executeOperation(
    { query, variables },
    { contextValue: new NoDb() as unknown as GraphQLContext },
  );
  assert(response.body.kind === 'single');
  return response.body.singleResult;
}

describe('DateScalar', () => {
  it('passes real YYYY-MM-DD dates through unchanged', () => {
    expect(DateScalar.serialize('2028-02-29')).toBe('2028-02-29');
    expect(DateScalar.parseValue('2027-01-04')).toBe('2027-01-04');
    expect(DateScalar.parseLiteral({ kind: Kind.STRING, value: '2027-01-04' })).toBe('2027-01-04');
  });

  it.each(['2027-02-30', '12/01/2026', '2027-1-4', '2027-01-04T00:00:00Z', ''])(
    'rejects %j as input with BAD_USER_INPUT',
    (value) => {
      expect(() => DateScalar.parseValue(value)).toThrow(
        expect.objectContaining({ extensions: { code: 'BAD_USER_INPUT' } }),
      );
      expect(() => DateScalar.parseLiteral({ kind: Kind.STRING, value })).toThrow(
        'Date must be a real calendar date written as YYYY-MM-DD',
      );
    },
  );

  it('rejects input that isn’t a string', () => {
    expect(() => DateScalar.parseValue(20270104)).toThrow('YYYY-MM-DD');
    expect(() => DateScalar.parseLiteral({ kind: Kind.INT, value: '20270104' })).toThrow(
      'Date must be a real calendar date written as YYYY-MM-DD; got "20270104".',
    );
  });

  it('refuses to send an invalid date', () => {
    expect(() => DateScalar.serialize('2027-02-30')).toThrow('Can\'t send "2027-02-30" as a Date.');
    expect(() => DateScalar.serialize(new Date())).toThrow('as a Date');
  });
});

describe('Date arguments through GraphQL', () => {
  // Standard GraphQL: an invalid literal makes the document invalid, so it fails validation
  // before anything runs. The message is still the scalar's.
  it.each(['2027-02-30', '12/01/2026'])(
    'rejects the inline date %j as GRAPHQL_VALIDATION_FAILED, with the scalar message',
    async (date) => {
      const result = await execute(`{ holidays(from: "${date}", to: "2027-12-31") { id } }`);
      expect(result.errors?.[0]).toMatchObject({
        message: expect.stringContaining(
          `Date must be a real calendar date written as YYYY-MM-DD; got "${date}".`,
        ) as unknown,
        extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
      });
    },
  );

  it('names a non-string inline literal as written, not by its syntax node', async () => {
    const result = await execute('{ holidays(from: 20270104, to: "2027-12-31") { id } }');
    expect(result.errors?.[0]).toMatchObject({
      message: expect.stringContaining('YYYY-MM-DD; got "20270104".') as unknown,
      extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
    });
    expect(result.errors?.[0]?.message).not.toContain('IntValue');
  });

  it.each(['2027-02-30', '12/01/2026'])(
    'rejects the date variable %j with BAD_USER_INPUT',
    async (date) => {
      const result = await execute(
        'query ($from: Date!) { holidays(from: $from, to: "2027-12-31") { id } }',
        { from: date },
      );
      expect(result.errors?.[0]).toMatchObject({
        message: expect.stringContaining(
          `Date must be a real calendar date written as YYYY-MM-DD; got "${date}".`,
        ) as unknown,
        extensions: { code: 'BAD_USER_INPUT' },
      });
    },
  );
});
