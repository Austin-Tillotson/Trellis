// Placeholder test so the API workspace's Vitest setup is exercised before 1.2 adds real code.
import { describe, expect, it } from 'vitest';

describe('api workspace', () => {
  it('runs tests in a Node environment', () => {
    expect(typeof process.versions.node).toBe('string');
  });
});
