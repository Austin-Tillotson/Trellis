import { describe, expect, it } from 'vitest';
import type { Db } from './db/client';
import { checkDatabase } from './health';

describe('checkDatabase', () => {
  it('reports ok when the query succeeds', async () => {
    const db = { execute: () => Promise.resolve({ rows: [] }) } as unknown as Db;
    expect(await checkDatabase(() => db)).toBe('ok');
  });

  it('reports error when the query fails', async () => {
    const db = { execute: () => Promise.reject(new Error('connection refused')) } as unknown as Db;
    expect(await checkDatabase(() => db)).toBe('error');
  });

  it('reports error when no database is configured', async () => {
    const missing = () => {
      throw new Error('DATABASE_URL is not set');
    };
    expect(await checkDatabase(missing)).toBe('error');
  });
});
