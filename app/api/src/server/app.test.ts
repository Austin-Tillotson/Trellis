import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApolloServer } from '../graphql/server';
import { createApp } from './app';

const apollo = createApolloServer();
let app: ReturnType<typeof createApp>;

beforeAll(async () => {
  await apollo.start();
  app = createApp(apollo);
});
afterAll(() => apollo.stop());

describe('local Express server', () => {
  it('GET /api/health returns ok', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok' });
  });

  it('POST /api/graphql answers the health query', async () => {
    const res = await request(app).post('/api/graphql').send({ query: '{ health { status } }' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { health: { status: 'ok' } } });
  });
});
