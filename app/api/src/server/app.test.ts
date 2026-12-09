import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { signLocalSession, verifyLocalAccessToken } from '../auth/local-jwt';
import { config } from '../config';
import { createApolloServer } from '../graphql/server';
import { createApp } from './app';

const apollo = createApolloServer();
let app: ReturnType<typeof createApp>;

beforeAll(async () => {
  await apollo.start();
  // Always local sign-in here, even if .env sets AUTH_MODE=cognito.
  app = createApp(apollo, {
    signInAs: (username) => signLocalSession(username),
    verifyToken: verifyLocalAccessToken,
  });
});
afterAll(() => apollo.stop());

describe('local Express server', () => {
  it('GET /api/health returns ok', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok' });
  });

  it('POST /api/graphql without a valid token answers 401, as API Gateway does', async () => {
    const query = { query: '{ health { status } }' };
    const noToken = await request(app).post('/api/graphql').send(query);
    expect(noToken.status).toBe(401);
    expect(noToken.body).toEqual({ message: 'Unauthorized' });

    const badToken = await request(app)
      .post('/api/graphql')
      .set('authorization', 'Bearer not-a-token')
      .send(query);
    expect(badToken.status).toBe(401);
  });

  it('POST /api/graphql answers 401 to an expired token', async () => {
    const nineHoursAgo = Date.now() - 9 * 60 * 60 * 1000; // tokens last 8 hours
    const { accessToken } = await signLocalSession('demo-employee', nineHoursAgo);
    const res = await request(app)
      .post('/api/graphql')
      .set('authorization', `Bearer ${accessToken}`)
      .send({ query: '{ health { status } }' });
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ message: 'Unauthorized' });
  });

  it('GET /api/graphql with a query string also needs a token', async () => {
    const res = await request(app).get('/api/graphql?query=%7Bhealth%7Bstatus%7D%7D');
    expect(res.status).toBe(401);
  });

  it.runIf(config.DATABASE_URL)(
    'POST /api/graphql answers a signed-in request (local database)',
    async () => {
      const { accessToken } = await signLocalSession('demo-manager');
      const res = await request(app)
        .post('/api/graphql')
        .set('authorization', `Bearer ${accessToken}`)
        .send({ query: '{ me { displayName role } }' });
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ data: { me: { displayName: 'Jordan Reyes', role: 'MANAGER' } } });
    },
  );

  it.runIf(config.DATABASE_URL)(
    'POST /api/graphql answers 401 for a valid token whose user isn’t an employee',
    async () => {
      const { accessToken } = await signLocalSession('not-an-employee');
      const res = await request(app)
        .post('/api/graphql')
        .set('authorization', `Bearer ${accessToken}`)
        .send({ query: '{ me { displayName } }' });
      expect(res.status).toBe(401);
      expect(JSON.stringify(res.body)).toContain('UNAUTHENTICATED');
    },
  );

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
