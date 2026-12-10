import { describe, expect, it } from 'vitest';
import { formatLongDate, greetingFor } from './timeOfDay';

/** A local time on December 9, 2026 (a Wednesday). */
const at = (hour: number, minute = 0) => new Date(2026, 11, 9, hour, minute);

describe('greetingFor', () => {
  it.each([
    [5, 'Good morning'],
    [11, 'Good morning'],
    [12, 'Good afternoon'],
    [17, 'Good afternoon'],
    [18, 'Good evening'],
    [23, 'Good evening'],
    [0, 'Good evening'],
    [4, 'Good evening'],
  ])('says the right thing at %i:00', (hour, greeting) => {
    expect(greetingFor(at(hour))).toBe(greeting);
  });

  it('changes on the hour', () => {
    expect(greetingFor(at(11, 59))).toBe('Good morning');
  });
});

describe('formatLongDate', () => {
  it('spells out the weekday, month and day', () => {
    expect(formatLongDate(at(9))).toBe('Wednesday, December 9');
  });
});
