import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { signLocalSession } from '../auth/local-jwt';
import { createApolloServer } from '../graphql/server';
import { createApp } from './app';

const apollo = createApolloServer();
let app: ReturnType<typeof createApp>;

beforeAll(async () => {
  await apollo.start();
  // Always local sign-in here, even if .env sets AUTH_MODE=cognito.
  app = createApp(apollo, (username) => signLocalSession(username));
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

  it('POST /api/auth/demo signs in as the demo user for the role', async () => {
    const res = await request(app).post('/api/auth/demo').send({ role: 'MANAGER' });
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(Object.keys(res.body as object).sort()).toEqual(['accessToken', 'expiresAt']);
  });

  it('POST /api/auth/demo rejects an unknown role', async () => {
    const res = await request(app).post('/api/auth/demo').send({ role: 'CEO' });
    expect(res.status).toBe(400);
  });

  it('POST /api/auth/demo answers invalid JSON with the same JSON 400 as the Lambda', async () => {
    const res = await request(app)
      .post('/api/auth/demo')
      .set('content-type', 'application/json')
      .send('{not json');
    expect(res.status).toBe(400);
    expect(res.headers['content-type']).toMatch(/^application\/json/);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual({ error: 'role must be EMPLOYEE, MANAGER or ADMIN' });
  });
});
