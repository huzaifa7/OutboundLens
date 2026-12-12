import { describe, expect, it } from 'vitest';
import {
  composite,
  contrastRatio,
  flatten,
  isLargeText,
  parseColour,
  REQUIRED,
  type Colour,
} from '../../scripts/lib/contrast.ts';

const c = (text: string): Colour => {
  const colour = parseColour(text);
  if (!colour) throw new Error(text);
  return colour;
};

describe('contrast ratio', () => {
  it('is 21 for black on white and 1 for the same colour', () => {
    expect(contrastRatio(c('#000'), c('#fff'))).toBeCloseTo(21, 5);
    expect(contrastRatio(c('#fff'), c('#000'))).toBeCloseTo(21, 5);
    expect(contrastRatio(c('#777'), c('#777'))).toBeCloseTo(1, 5);
  });

  it('matches the published mid-grey cases', () => {
    expect(contrastRatio(c('#767676'), c('#ffffff'))).toBeCloseTo(4.54, 2);
    expect(contrastRatio(c('#777777'), c('#ffffff'))).toBeCloseTo(4.48, 2);
    expect(contrastRatio(c('#777777'), c('#ffffff'))).toBeLessThan(REQUIRED.text);
  });
});

describe('colours', () => {
  it('reads hex, rgb and rgba forms', () => {
    expect(c('#fff')).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(c('rgb(10, 20, 30)')).toEqual({ r: 10, g: 20, b: 30, a: 1 });
    expect(c('rgb(10 20 30 / 50%)').a).toBeCloseTo(0.5);
    expect(c('rgba(0,0,0,0.25)').a).toBeCloseTo(0.25);
    expect(c('#00000080').a).toBeCloseTo(0.5, 2);
    expect(c('color(srgb 1 0.5 0 / 0.5)')).toEqual({ r: 255, g: 127.5, b: 0, a: 0.5 });
    expect(parseColour('not-a-colour')).toBeUndefined();
  });

  it('judges a half-transparent border by what is seen over each background', () => {
    const border = c('rgba(0, 0, 0, 0.5)');
    const onWhite = contrastRatio(border, c('#ffffff'));
    const onBlack = contrastRatio(border, c('#000000'));
    expect(onWhite).toBeGreaterThan(3);
    expect(onBlack).toBeCloseTo(1, 5);
  });

  it('lays layers over a base, nearest first', () => {
    const seen = flatten([c('rgba(255,0,0,0.5)'), c('rgba(0,0,255,0.5)')], c('#ffffff'));
    const expected = composite(
      c('rgba(255,0,0,0.5)'),
      composite(c('rgba(0,0,255,0.5)'), c('#fff')),
    );
    expect(seen.r).toBeCloseTo(expected.r);
    expect(seen.b).toBeCloseTo(expected.b);
    expect(seen.a).toBe(1);
  });
});

describe('large text', () => {
  it('is 24 px, or about 18.66 px and bold', () => {
    expect(isLargeText(24, 400)).toBe(true);
    expect(isLargeText(18.66, 700)).toBe(true);
    expect(isLargeText(18.66, 400)).toBe(false);
    expect(isLargeText(13, 700)).toBe(false);
  });
});
