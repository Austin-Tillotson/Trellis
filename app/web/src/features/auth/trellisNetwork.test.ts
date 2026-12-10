import { describe, expect, it } from 'vitest';
import { parseRgb } from './trellisNetwork';

describe('parseRgb', () => {
  it('reads six-digit hex', () => {
    expect(parseRgb('#7c83ff')).toBe('124, 131, 255');
    expect(parseRgb(' #7C83FF ')).toBe('124, 131, 255');
  });

  it('reads three-digit hex', () => {
    expect(parseRgb('#78f')).toBe('119, 136, 255');
  });

  it('reads rgb() with commas or spaces', () => {
    expect(parseRgb('rgb(124, 131, 255)')).toBe('124, 131, 255');
    expect(parseRgb('rgb(124 131 255)')).toBe('124, 131, 255');
  });

  it('returns null for formats it does not read', () => {
    expect(parseRgb('oklch(0.7 0.15 275)')).toBeNull();
    expect(parseRgb('color-mix(in srgb, #7c83ff 50%, transparent)')).toBeNull();
    expect(parseRgb('rgb(300, 0, 0)')).toBeNull();
    expect(parseRgb('')).toBeNull();
  });
});
