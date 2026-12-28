/**
 * WCAG 2.x contrast for the design tokens. Pure functions, plus the list of token pairs the UI
 * actually draws; `contrast.test.ts` reads the values from tokens.css and checks each pair, so a
 * token change that breaks contrast fails a test.
 */

/** A colour as sRGB channels, 0–255. */
export type Rgb = readonly [number, number, number];

/** AA minimums: normal text; large text, icons, control borders and the focus ring. */
export const MIN_TEXT = 4.5;
export const MIN_NON_TEXT = 3;

/** Reads `#rgb`, `#rrggbb` or `rgb(r, g, b)` (commas or spaces); `null` for anything else. */
export function parseColor(value: string): Rgb | null {
  const color = value.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(color)?.[1];
  if (hex) {
    const full = hex.length === 3 ? [...hex].map((digit) => digit + digit).join('') : hex;
    return [
      parseInt(full.slice(0, 2), 16),
      parseInt(full.slice(2, 4), 16),
      parseInt(full.slice(4), 16),
    ];
  }
  const rgb = /^rgb\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})\s*\)$/.exec(color);
  if (rgb) {
    const channels: Rgb = [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
    if (channels.every((channel) => channel <= 255)) return channels;
  }
  return null;
}

/** WCAG relative luminance, 0 (black) to 1 (white). */
export function relativeLuminance([r, g, b]: Rgb): number {
  const linear = (channel: number) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

/** WCAG contrast ratio between two opaque colours, 1 to 21, in either order. */
export function contrastRatio(a: Rgb, b: Rgb): number {
  const [la, lb] = [relativeLuminance(a), relativeLuminance(b)];
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** `share` (0–1) of `color` over `backdrop`, as the browser paints a translucent colour. */
export function mixOver([r, g, b]: Rgb, share: number, [br, bg, bb]: Rgb): Rgb {
  const mix = (channel: number, backdrop: number) => channel * share + backdrop * (1 - share);
  return [mix(r, br), mix(g, bg), mix(b, bb)];
}

/**
 * The custom properties declared in a stylesheet's `:root` blocks, name (with `--`) to raw value.
 * Comments are dropped; a later declaration wins, as in CSS.
 */
export function parseTokens(css: string): Record<string, string> {
  const tokens: Record<string, string> = {};
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [, body = ''] of withoutComments.matchAll(/:root\s*\{([^}]*)\}/g)) {
    for (const [, name = '', value = ''] of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
      tokens[name] = value.trim();
    }
  }
  return tokens;
}

/**
 * The colour a token paints over `backdrop`. Follows `var(--x)` and reads the one translucent
 * form tokens.css uses, `color-mix(in srgb, var(--x) N%, transparent)`. Throws for anything else,
 * so a token in a new format is noticed rather than skipped.
 */
export function resolveToken(tokens: Record<string, string>, name: string, backdrop: Rgb): Rgb {
  const value = tokens[name];
  if (value === undefined) throw new Error(`No token ${name} in tokens.css`);
  const alias = /^var\((--[\w-]+)\)$/.exec(value)?.[1];
  if (alias) return resolveToken(tokens, alias, backdrop);
  const mix = /^color-mix\(in srgb,\s*var\((--[\w-]+)\)\s+([\d.]+)%,\s*transparent\)$/.exec(value);
  if (mix?.[1] && mix[2]) {
    return mixOver(resolveToken(tokens, mix[1], backdrop), Number(mix[2]) / 100, backdrop);
  }
  const color = parseColor(value);
  if (!color) throw new Error(`Can't read ${name}: ${value}`);
  return color;
}

/** A foreground token drawn on a background token, and the minimum ratio it needs. */
export type ContrastPair = {
  /** What it is in the UI, for the failure message. */
  use: string;
  fg: string;
  bg: string;
  /** For a translucent `bg` (the `-soft` tokens): the surface it's drawn over. */
  over?: string;
  min: number;
};

const SURFACES = ['--bg', '--surface', '--surface-2', '--surface-3'] as const;

/** One pair per surface. */
function onEverySurface(use: string, fg: string, min: number): ContrastPair[] {
  return SURFACES.map((bg) => ({ use, fg, bg, min }));
}

/**
 * A translucent background (pill, soft button, banner) over the surfaces it appears on: the page
 * (--bg, e.g. the offline banner), cards and raised controls.
 */
function onSoft(use: string, fg: string, bg: string, min = MIN_TEXT): ContrastPair[] {
  return (['--bg', '--surface', '--surface-2'] as const).map((over) => ({
    use,
    fg,
    bg,
    over,
    min,
  }));
}

/** The token pairs the UI draws, from the components' CSS Modules. */
export const CONTRAST_PAIRS: readonly ContrastPair[] = [
  // Body, secondary and muted text, and Markdown prose.
  ...onEverySurface('Body text', '--text', MIN_TEXT),
  ...onEverySurface('Secondary text', '--text-2', MIN_TEXT),
  ...onEverySurface('Muted text (hints, meta)', '--text-3', MIN_TEXT),
  ...onEverySurface('Markdown prose', '--prose-text', MIN_TEXT),
  // Links and accent text.
  ...onEverySurface('Links (base.css a)', '--accent', MIN_TEXT),
  ...onEverySurface('Accent text', '--accent-text', MIN_TEXT),
  ...onEverySurface('Markdown links', '--accent-light', MIN_TEXT),
  // Field error messages and danger text.
  ...onEverySurface('Field error messages', '--danger-text', MIN_TEXT),
  ...onEverySurface('Danger text and ghost danger button', '--danger', MIN_TEXT),
  // Pills, tags, nav badges and soft buttons: text on a 12% tint of its own colour.
  ...onSoft('Accent pill, nav badge, tag hover', '--accent-text', '--accent-soft'),
  ...onSoft('Success pill', '--success', '--success-soft'),
  ...onSoft('Warning pill', '--warning', '--warning-soft'),
  ...onSoft('Danger pill and soft danger button', '--danger', '--danger-soft'),
  ...onSoft('Danger banner text', '--danger-text', '--danger-soft'),
  { use: 'Neutral pill', fg: '--text-2', bg: '--surface-3', min: MIN_TEXT },
  // Text and icons on other soft tints.
  ...onSoft('Offline banner text', '--text', '--warning-soft'),
  ...onSoft('Request dialog heads-up text', '--text-2', '--warning-soft'),
  ...onSoft('Checked radio card text', '--text', '--accent-soft'),
  ...onSoft('Checked radio card description', '--text-2', '--accent-soft'),
  ...onSoft('Login feature icons', '--accent', '--accent-soft', MIN_NON_TEXT),
  // Icons.
  { use: 'Warning icons', fg: '--warning', bg: '--bg', min: MIN_NON_TEXT },
  { use: 'Warning icons', fg: '--warning', bg: '--surface', min: MIN_NON_TEXT },
  { use: 'Logo marks', fg: '--bg', bg: '--accent', min: MIN_NON_TEXT },
  // Buttons.
  { use: 'Primary button', fg: '--accent-ink', bg: '--accent', min: MIN_TEXT },
  { use: 'Primary button, hover', fg: '--accent-ink', bg: '--accent-text', min: MIN_TEXT },
  { use: 'Secondary button', fg: '--text', bg: '--surface-2', min: MIN_TEXT },
  { use: 'Ghost button', fg: '--text-2', bg: '--surface', min: MIN_TEXT },
  { use: 'Ghost button, hover', fg: '--text', bg: '--surface-2', min: MIN_TEXT },
  // The focus ring: base.css draws :focus-visible with --accent.
  ...onEverySurface('Focus ring', '--accent', MIN_NON_TEXT),
  // Borders of form controls (decorative borders keep --border and aren't checked).
  ...onEverySurface('Form control border', '--border-control', MIN_NON_TEXT),
  ...onEverySurface('Form control border, hover', '--border-control-hover', MIN_NON_TEXT),
  // SegmentedControl: the track's border on what it sits on (the page, cards, dialogs, the editor
  // toolbar), and the selected option's inset accent border on its fill.
  ...(['--bg', '--surface', '--surface-2'] as const).map((bg) => ({
    use: 'Segmented track border',
    fg: '--border-control',
    bg,
    min: MIN_NON_TEXT,
  })),
  { use: 'Segmented selected border', fg: '--accent', bg: '--surface-3', min: MIN_NON_TEXT },
  { use: 'Segmented selected label', fg: '--text', bg: '--surface-3', min: MIN_TEXT },
];
