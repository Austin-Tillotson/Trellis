import { GraphQLError } from 'graphql';
import { describe, expect, it } from 'vitest';
import { describeOutcomes, describeRejection } from './race-outcome';

describe('race outcomes', () => {
  it('describe a GraphQL rejection with its code, message and field errors', () => {
    const error = new GraphQLError('Check the request.', {
      extensions: { code: 'BAD_USER_INPUT', fieldErrors: { startDate: 'Overlaps.' } },
    });
    expect(describeRejection(error)).toBe(
      'rejected BAD_USER_INPUT: Check the request. {"startDate":"Overlaps."}',
    );
    expect(
      describeRejection(new GraphQLError('Already decided', { extensions: { code: 'CONFLICT' } })),
    ).toBe('rejected CONFLICT: Already decided');
  });

  it('describe a driver error with its SQLSTATE, and anything else as text', () => {
    const deadlock = Object.assign(new Error('deadlock detected'), { code: '40P01' });
    expect(describeRejection(deadlock)).toBe('rejected Error (40P01): deadlock detected');
    expect(describeRejection(new TypeError('boom'))).toBe('rejected TypeError: boom');
    expect(describeRejection('nope')).toBe('rejected: nope');
  });

  it('list every outcome in order, saying what a success saved', () => {
    const results: PromiseSettledResult<{ id: string }>[] = [
      { status: 'fulfilled', value: { id: 'r-1' } },
      { status: 'rejected', reason: new TypeError('boom') },
    ];
    expect(describeOutcomes(results, (row) => row.id)).toBe(
      '1: saved r-1; 2: rejected TypeError: boom',
    );
  });
});
