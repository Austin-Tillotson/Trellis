import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearSecretCache,
  loadSecret,
  parseConfig,
  requireCognitoSetting,
  resolveDatabaseUrl,
} from './config';

describe('parseConfig', () => {
  it('applies defaults when variables are not set', () => {
    const config = parseConfig({});
    expect(config.NODE_ENV).toBe('development');
    expect(config.API_PORT).toBe(4000);
    expect(config.APP_VERSION).toBeTruthy();
  });

  it('reads and coerces values from the environment', () => {
    const config = parseConfig({
      NODE_ENV: 'production',
      API_PORT: '8080',
      APP_VERSION: 'abc123',
      AUTH_MODE: 'cognito',
    });
    expect(config).toEqual({
      NODE_ENV: 'production',
      API_PORT: 8080,
      APP_VERSION: 'abc123',
      AUTH_MODE: 'cognito',
    });
  });

  it('fails fast with a message naming the bad variable', () => {
    expect(() => parseConfig({ API_PORT: 'not-a-port' })).toThrow(
      /Invalid environment configuration[\s\S]*PORT/,
    );
  });
});

describe('AUTH_MODE', () => {
  it('defaults to local sign-in for development', () => {
    expect(parseConfig({}).AUTH_MODE).toBe('local');
  });

  it('refuses local sign-in in production', () => {
    expect(() => parseConfig({ NODE_ENV: 'production' })).toThrow(/AUTH_MODE[\s\S]*cognito/);
  });
});

describe('requireCognitoSetting', () => {
  it('returns the value when set, and names the variable when not', () => {
    const config = parseConfig({ AUTH_MODE: 'cognito', COGNITO_CLIENT_ID: 'abc' });
    expect(requireCognitoSetting(config, 'COGNITO_CLIENT_ID')).toBe('abc');
    expect(() => requireCognitoSetting(config, 'COGNITO_USER_POOL_ID')).toThrow(
      'COGNITO_USER_POOL_ID must be set when AUTH_MODE=cognito',
    );
  });
});

describe('loadSecret', () => {
  beforeEach(() => clearSecretCache());

  it('reads each parameter once and reuses the value', async () => {
    const read = vi.fn((name: string) => Promise.resolve(`value-of-${name}`));
    expect(await loadSecret('/a/b', read)).toBe('value-of-/a/b');
    expect(await loadSecret('/a/b', read)).toBe('value-of-/a/b');
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('tries again after a failed read', async () => {
    const read = vi
      .fn<(name: string) => Promise<string>>()
      .mockRejectedValueOnce(new Error('throttled'))
      .mockResolvedValueOnce('ok');
    await expect(loadSecret('/a/b', read)).rejects.toThrow('throttled');
    expect(await loadSecret('/a/b', read)).toBe('ok');
  });
});

describe('resolveDatabaseUrl', () => {
  beforeEach(() => clearSecretCache());

  const pooled = 'postgres://app:secret@ep-x-pooler.us-east-1.aws.neon.tech/neondb';
  const direct = 'postgres://app:secret@ep-x.us-east-1.aws.neon.tech/neondb';
  const read = (name: string) =>
    Promise.resolve(name === '/trellis/prod/database-url' ? pooled : direct);
  const aws = parseConfig({
    DATABASE_URL_PARAM: '/trellis/prod/database-url',
    DATABASE_URL_DIRECT_PARAM: '/trellis/prod/database-url-direct',
  });

  it('uses DATABASE_URL when it is set (local development)', async () => {
    const local = parseConfig({
      DATABASE_URL: 'postgres://trellis:trellis@localhost:5432/trellis',
    });
    const neverRead = vi.fn<(name: string) => Promise<string>>();
    expect(await resolveDatabaseUrl('direct', local, neverRead)).toBe(local.DATABASE_URL);
    expect(neverRead).not.toHaveBeenCalled();
  });

  it('loads the pooled and direct URLs from their SSM parameters in AWS', async () => {
    expect(await resolveDatabaseUrl('pooled', aws, read)).toBe(pooled);
    expect(await resolveDatabaseUrl('direct', aws, read)).toBe(direct);
  });

  it('names the missing setting when nothing is configured', async () => {
    await expect(resolveDatabaseUrl('direct', parseConfig({}))).rejects.toThrow(
      /DATABASE_URL_DIRECT_PARAM/,
    );
  });

  it('rejects a parameter that does not hold a postgres URL, without echoing it', async () => {
    const wrong = () => Promise.resolve('not-a-url-but-maybe-a-secret');
    const error = await resolveDatabaseUrl('pooled', aws, wrong).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain('/trellis/prod/database-url');
    expect((error as Error).message).not.toContain('maybe-a-secret');
  });

  it('rejects a parameter name that is not an SSM path', () => {
    expect(() => parseConfig({ DATABASE_URL_PARAM: 'database-url' })).toThrow(/DATABASE_URL_PARAM/);
  });
});
