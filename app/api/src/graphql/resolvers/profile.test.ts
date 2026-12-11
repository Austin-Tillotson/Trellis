// updateMyProfile through GraphQL: who it can change, the response, and the error shape.
// The input rules and the transaction are tested in employees/profile*.test.ts.
import assert from 'node:assert';
import { buildSchema } from 'graphql';
import { describe, expect, it } from 'vitest';
import { config } from '../../config';
import { getDb, type Db } from '../../db/client';
import { seedId } from '../../db/seed/build';
import { buildContext, type GraphQLContext } from '../context';
import { createApolloServer, typeDefs } from '../server';

const UPDATE = `mutation ($input: UpdateMyProfileInput!) {
  updateMyProfile(input: $input) {
    id displayName pronouns phone bio isViewer
    skills { name }
  }
}`;

/** Thrown inside a transaction to undo everything the test wrote. */
class Rollback extends Error {}

/**
 * A context whose database throws if touched: proves bad input is rejected before any query. A
 * class, because Apollo copies the context keeping its prototype (a plain getter would run then).
 */
class NoDb {
  readonly viewer = { id: seedId('employee', 'sam') };
  get db(): never {
    throw new Error('database should not be used');
  }
}

async function execute(query: string, variables: Record<string, unknown>, ctx: GraphQLContext) {
  const response = await createApolloServer().executeOperation(
    { query, variables },
    { contextValue: ctx },
  );
  assert(response.body.kind === 'single');
  return response.body.singleResult;
}

describe('updateMyProfile schema', () => {
  it('takes no ID, so it can only change the signed-in employee', () => {
    const schema = buildSchema(typeDefs);
    const mutation = schema.getMutationType()?.getFields().updateMyProfile;
    expect(mutation?.args.map((arg) => arg.name)).toEqual(['input']);
    const input = schema.getType('UpdateMyProfileInput');
    assert(input && 'getFields' in input);
    expect(Object.keys(input.getFields())).toEqual([
      'preferredName',
      'pronouns',
      'phone',
      'bio',
      'skills',
    ]);
  });
});

describe('updateMyProfile input errors', () => {
  it('returns BAD_USER_INPUT with a message per field, before touching the database', async () => {
    const result = await execute(
      UPDATE,
      { input: { phone: 'call me', skills: Array.from({ length: 11 }, (_, i) => `S${i}`) } },
      new NoDb() as unknown as GraphQLContext,
    );
    expect(result.data).toBeNull();
    expect(result.errors).toHaveLength(1);
    expect(result.errors?.[0]).toMatchObject({
      extensions: {
        code: 'BAD_USER_INPUT',
        fieldErrors: {
          phone: 'Phone can only contain digits, spaces and + ( ) - .',
          skills: 'Choose at most 10 skills.',
        },
      },
    });
  });
});

describe.runIf(config.DATABASE_URL)('updateMyProfile (against the local database)', () => {
  it("saves the viewer's own profile and returns it fresh", async () => {
    await expect(
      getDb().transaction(async (tx) => {
        const db = tx as unknown as Db;
        const ctx = await buildContext({ username: 'demo-employee' }, db);
        const result = await execute(
          UPDATE,
          {
            input: {
              preferredName: 'Sammy',
              pronouns: 'he/they',
              bio: '  Design systems, still.  ',
              skills: ['react', 'GraphQL', 'Storybook'],
            },
          },
          ctx,
        );

        expect(result.errors).toBeUndefined();
        expect(result.data?.updateMyProfile).toEqual({
          id: seedId('employee', 'sam'), // the viewer, so Apollo updates Employee:<Sam's id>
          displayName: 'Sammy Chen',
          pronouns: 'he/they',
          phone: '(555) 014-7781',
          bio: 'Design systems, still.',
          isViewer: true,
          skills: [{ name: 'React' }, { name: 'GraphQL' }, { name: 'Storybook' }],
        });

        // A later read in the same request sees the change, not the cached row.
        const again = await execute(
          `query ($id: ID!) { employee(id: $id) { displayName skills { name } } }`,
          { id: seedId('employee', 'sam') },
          ctx,
        );
        expect(again.data?.employee).toEqual({
          displayName: 'Sammy Chen',
          skills: [{ name: 'React' }, { name: 'GraphQL' }, { name: 'Storybook' }],
        });

        // Jordan signing in changes Jordan, not Sam.
        const jordan = await execute(
          UPDATE,
          { input: { pronouns: 'they/them' } },
          await buildContext({ username: 'demo-manager' }, db),
        );
        expect(jordan.data?.updateMyProfile).toMatchObject({
          id: seedId('employee', 'jordan'),
          displayName: 'Jordan Reyes',
        });
        throw new Rollback();
      }),
    ).rejects.toBeInstanceOf(Rollback);
  });
});
