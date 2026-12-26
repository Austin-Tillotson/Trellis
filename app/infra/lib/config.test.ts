import { describe, expect, it } from 'vitest';
import { loadConfig } from './config';

describe('loadConfig', () => {
  it('reads the alert email and account from the environment', () => {
    const config = loadConfig({
      TRELLIS_ALERT_EMAIL: ' alerts@example.com ',
      CDK_DEFAULT_ACCOUNT: '123456789012',
    });
    expect(config.budget.alertEmail).toBe('alerts@example.com');
    expect(config.account).toBe('123456789012');
    expect(config.region).toBe('us-east-1');
  });

  it('resets the demo data at 03:00 Denver time every day', () => {
    const { demoReset } = loadConfig({ TRELLIS_ALERT_EMAIL: 'alerts@example.com' });
    expect(demoReset).toEqual({ cron: 'cron(0 3 * * ? *)', timeZone: 'America/Denver' });
  });

  it('rejects a missing alert email', () => {
    expect(() => loadConfig({})).toThrow(/TRELLIS_ALERT_EMAIL/);
  });

  it('rejects a malformed alert email', () => {
    expect(() => loadConfig({ TRELLIS_ALERT_EMAIL: 'not-an-email' })).toThrow(
      /TRELLIS_ALERT_EMAIL/,
    );
  });
});
