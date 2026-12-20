import { describe, expect, it } from 'vitest';
import {
  CONTRAST_PAIRS,
  contrastRatio,
  mixOver,
  parseColor,
  parseTokens,
  resolveToken,
} from './contrast';
import tokensCss from './tokens.css?raw';

describe('contrastRatio', () => {
  it('matches the WCAG extremes and is symmetric', () => {
    expect(contrastRatio([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 5);
    expect(contrastRatio([255, 255, 255], [255, 255, 255])).toBe(1);
    expect(contrastRatio([17, 17, 20], [237, 237, 240])).toBeCloseTo(
      contrastRatio([237, 237, 240], [17, 17, 20]),
      10,
    );
  });

  it('matches known reference values', () => {
    // #767676 on white is the classic 4.54:1; #777777 falls just short.
    expect(contrastRatio([118, 118, 118], [255, 255, 255])).toBeCloseTo(4.54, 2);
    expect(contrastRatio([119, 119, 119], [255, 255, 255])).toBeLessThan(4.5);
  });
});

describe('parseColor', () => {
  it('reads #rgb, #rrggbb and rgb()', () => {
    expect(parseColor('#7c83ff')).toEqual([124, 131, 255]);
    expect(parseColor(' #78F ')).toEqual([119, 136, 255]);
    expect(parseColor('rgb(1 2 3)')).toEqual([1, 2, 3]);
  });

  it('returns null for other formats', () => {
    expect(parseColor('oklch(0.7 0.15 275)')).toBeNull();
    expect(parseColor('rgb(300, 0, 0)')).toBeNull();
  });
});

describe('parseTokens and resolveToken', () => {
  const css = `/* --ignored: #fff; */
    :root { --a: #000000; --b: var(--a); --soft: color-mix(in srgb, var(--c) 50%, transparent); }
    :root { --c: #ffffff; }`;
  const tokens = parseTokens(css);

  it('collects every :root custom property, without comments', () => {
    expect(tokens).toEqual({
      '--a': '#000000',
      '--b': 'var(--a)',
      '--soft': 'color-mix(in srgb, var(--c) 50%, transparent)',
      '--c': '#ffffff',
    });
  });

  it('follows aliases and paints color-mix over the backdrop', () => {
    expect(resolveToken(tokens, '--b', [9, 9, 9])).toEqual([0, 0, 0]);
    expect(resolveToken(tokens, '--soft', [0, 0, 0])).toEqual(
      mixOver([255, 255, 255], 0.5, [0, 0, 0]),
    );
  });

  it('throws for a missing token or a format it can’t read', () => {
    expect(() => resolveToken(tokens, '--nope', [0, 0, 0])).toThrow('No token --nope');
    expect(() => resolveToken({ '--x': 'oklch(0.5 0 0)' }, '--x', [0, 0, 0])).toThrow(
      "Can't read --x",
    );
  });
});

describe('token contrast (tokens.css)', () => {
  const tokens = parseTokens(tokensCss);

  it('reads the tokens from tokens.css', () => {
    expect(tokens['--surface']).toMatch(/^#/);
    expect(CONTRAST_PAIRS.length).toBeGreaterThan(40);
  });

  it('meets the minimum for every pair the UI draws', () => {
    const failures = CONTRAST_PAIRS.flatMap(({ use, fg, bg, over, min }) => {
      const backdrop = resolveToken(tokens, over ?? bg, [0, 0, 0]);
      const ratio = contrastRatio(
        resolveToken(tokens, fg, backdrop),
        resolveToken(tokens, bg, backdrop),
      );
      return ratio >= min
        ? []
        : [
            `${use}: ${fg} on ${bg}${over ? ` over ${over}` : ''} is ${ratio.toFixed(2)}:1, needs ${min}:1`,
          ];
    });
    expect(failures).toEqual([]);
  });
});
