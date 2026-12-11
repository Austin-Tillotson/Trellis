import { describe, expect, it } from 'vitest';
import { formatJoined, telHref } from './profileFormat';

describe('formatJoined', () => {
  it('shows the month and year someone joined', () => {
    expect(formatJoined('2021-03-15')).toBe('Joined Mar 2021');
  });

  it('keeps the month on the first and last day, whatever the time zone', () => {
    // Read as UTC: a local-time parse would put 1 March in February west of Greenwich.
    expect(formatJoined('2021-03-01')).toBe('Joined Mar 2021');
    expect(formatJoined('2019-12-31')).toBe('Joined Dec 2019');
  });
});

describe('telHref', () => {
  it('keeps only digits, and a leading +', () => {
    expect(telHref('(555) 014-2231')).toBe('tel:5550142231');
    expect(telHref(' +44 20 7946 0958 ')).toBe('tel:+442079460958');
    expect(telHref('555.014.2231')).toBe('tel:5550142231');
  });
});
