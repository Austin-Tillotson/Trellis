import assert from 'node:assert';
import { describe, expect, it } from 'vitest';
import { config } from '../../config';
import type { GraphQLContext } from '../context';
import { createApolloServer } from '../server';

describe('health query', () => {
  it('returns status and version', async () => {
    const server = createApolloServer();
    const response = await server.executeOperation(
      { query: '{ health { status version } }' },
      // The health resolver uses nothing from the context.
      { contextValue: {} as GraphQLContext },
    );

    assert(response.body.kind === 'single');
    expect(response.body.singleResult.errors).toBeUndefined();
    expect(response.body.singleResult.data).toEqual({
      health: { status: 'ok', version: config.APP_VERSION },
    });
  });
});
