import { describe, expect, it } from 'vitest';
import { DEMO_RESET, resetLabel } from './demo';

describe('demo reset time', () => {
  it('says the reset time exactly as the login page shows it', () => {
    expect(DEMO_RESET.label).toBe('3:00 am Mountain Time');
  });

  it('builds the label from the hour, so moving the reset moves the text', () => {
    expect(DEMO_RESET.label).toBe(resetLabel(DEMO_RESET.hour));
    expect(resetLabel(4)).toBe('4:00 am Mountain Time');
    expect(resetLabel(0)).toBe('12:00 am Mountain Time');
    expect(resetLabel(12)).toBe('12:00 pm Mountain Time');
    expect(resetLabel(23)).toBe('11:00 pm Mountain Time');
  });
});
