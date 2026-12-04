import { describe, expect, it } from 'vitest';
import { parseConfig } from './config';

describe('parseConfig', () => {
  it('applies defaults when variables are not set', () => {
    const config = parseConfig({});
    expect(config.NODE_ENV).toBe('development');
    expect(config.API_PORT).toBe(4000);
    expect(config.APP_VERSION).toBeTruthy();
  });

  it('reads and coerces values from the environment', () => {
    const config = parseConfig({ NODE_ENV: 'production', API_PORT: '8080', APP_VERSION: 'abc123' });
    expect(config).toEqual({ NODE_ENV: 'production', API_PORT: 8080, APP_VERSION: 'abc123' });
  });

  it('fails fast with a message naming the bad variable', () => {
    expect(() => parseConfig({ API_PORT: 'not-a-port' })).toThrow(
      /Invalid environment configuration[\s\S]*PORT/,
    );
  });
});
