/**
 * WCAG 2.x contrast, used by the panel's colour checks (Feature 9, spec FR-019).
 * Colours are `{ r, g, b, a }` with r, g, b in 0..255 and a in 0..1.
 */

export interface Colour {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
}

/** Reads `rgb(…)`, `rgba(…)` (comma or space form) and `#rgb`, `#rrggbb`, `#rrggbbaa`. */
export function parseColour(text: string): Colour | undefined {
  const value = text.trim().toLowerCase();
  if (value === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  const hex = /^#([0-9a-f]{3,8})$/.exec(value)?.[1];
  if (hex !== undefined) {
    const full =
      hex.length === 3 || hex.length === 4
        ? hex
            .split('')
            .map((digit) => digit + digit)
            .join('')
        : hex;
    if (full.length !== 6 && full.length !== 8) return undefined;
    const channel = (at: number): number => Number.parseInt(full.slice(at, at + 2), 16);
    return {
      r: channel(0),
      g: channel(2),
      b: channel(4),
      a: full.length === 8 ? channel(6) / 255 : 1,
    };
  }
  const srgb = /^color\(srgb\s+([^)]*)\)$/.exec(value)?.[1];
  if (srgb !== undefined) {
    const parts = srgb.split(/[\s/]+/).filter((part) => part !== '');
    const [r, g, b, a] = parts.map((part) =>
      part.endsWith('%') ? Number.parseFloat(part) / 100 : Number.parseFloat(part),
    );
    if (r === undefined || g === undefined || b === undefined) return undefined;
    const colour = { r: r * 255, g: g * 255, b: b * 255, a: a ?? 1 };
    return Object.values(colour).some(Number.isNaN) ? undefined : colour;
  }
  const functional = /^rgba?\(([^)]*)\)$/.exec(value)?.[1];
  if (functional === undefined) return undefined;
  const parts = functional.split(/[\s,/]+/).filter((part) => part !== '');
  if (parts.length < 3) return undefined;
  const number = (part: string | undefined, scale: number): number => {
    if (part === undefined) return 1;
    return part.endsWith('%') ? (Number.parseFloat(part) / 100) * scale : Number.parseFloat(part);
  };
  const colour = {
    r: number(parts[0], 255),
    g: number(parts[1], 255),
    b: number(parts[2], 255),
    a: parts.length > 3 ? number(parts[3], 1) : 1,
  };
  return Object.values(colour).some(Number.isNaN) ? undefined : colour;
}

/** The colour seen when `top` is drawn over `below` (standard alpha compositing). */
export function composite(top: Colour, below: Colour): Colour {
  const a = top.a + below.a * (1 - top.a);
  if (a === 0) return { r: 0, g: 0, b: 0, a: 0 };
  const mix = (t: number, b: number): number => (t * top.a + b * below.a * (1 - top.a)) / a;
  return { r: mix(top.r, below.r), g: mix(top.g, below.g), b: mix(top.b, below.b), a };
}

/** Lays a stack of colours (nearest first) over an opaque base, to give the colour behind an element. */
export function flatten(layers: readonly Colour[], base: Colour): Colour {
  let result = base;
  for (const layer of [...layers].reverse()) result = composite(layer, result);
  return result;
}

const linear = (channel: number): number => {
  const value = channel / 255;
  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
};

/** Relative luminance of an opaque colour. */
export function luminance(colour: Colour): number {
  return 0.2126 * linear(colour.r) + 0.7152 * linear(colour.g) + 0.0722 * linear(colour.b);
}

/**
 * Contrast ratio of `foreground` on `background`, 1 to 21. A see-through foreground is first
 * laid over the background, so a half-transparent border is judged by what is actually seen.
 */
export function contrastRatio(foreground: Colour, background: Colour): number {
  const seen = foreground.a < 1 ? composite(foreground, background) : foreground;
  const [lighter, darker] = [luminance(seen), luminance(background)].sort((a, b) => b - a) as [
    number,
    number,
  ];
  return (lighter + 0.05) / (darker + 0.05);
}

/** What the panel asks of a pair (spec FR-019): text 4.5, large text 3, marks 3. */
export type Need = 'text' | 'large-text' | 'mark';
export const REQUIRED: Readonly<Record<Need, number>> = { text: 4.5, 'large-text': 3, mark: 3 };

/** Large text is 18 pt (24 px), or 14 pt (about 18.66 px) and bold. */
export function isLargeText(fontSizePx: number, fontWeight: number): boolean {
  return fontSizePx >= 24 || (fontSizePx >= 18.66 && fontWeight >= 700);
}
