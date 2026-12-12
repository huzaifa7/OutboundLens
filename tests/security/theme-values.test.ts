import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (file: string): string => readFileSync(join('src', 'webview', 'src', file), 'utf8');

/** Style sheets with their comments removed. */
const SHEETS = ['styles.css', 'graph/graph.css'].map((file) => ({
  file,
  css: read(file).replace(/\/\*[\s\S]*?\*\//g, ''),
}));

const COLOUR_PROPERTIES =
  /(^|[;{\s])(color|background(?:-color)?|border(?:-[a-z]+)*|outline(?:-color)?|fill|stroke|box-shadow|text-decoration-color|accent-color|caret-color)\s*:\s*([^;}]*)/g;

/** Values a theme change reaches without a reload (spec FR-020). */
const ALLOWED_WORDS =
  /^(none|transparent|currentcolor|inherit|initial|unset|auto|solid|dashed|dotted|double|0|[\d.]+(px|em|rem|%))$/i;

describe('every colour follows the theme (FR-020)', () => {
  for (const { file, css } of SHEETS) {
    it(`${file} has no colour literal`, () => {
      expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(css).not.toMatch(/\b(rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch)\s*\(/i);
    });

    it(`${file} gives colour properties only theme variables or neutral words`, () => {
      const odd: string[] = [];
      for (const match of css.matchAll(COLOUR_PROPERTIES)) {
        const value = (match[3] ?? '').trim();
        // Take away the pieces that are fine, and see if any word is left.
        let flat = value;
        for (let pass = 0; pass < 6; pass += 1) {
          flat = flat
            .replace(/var\(--vscode-[\w-]+\)/g, ' ')
            .replace(/var\(--vscode-[\w-]+\s*,\s*([^()]*)\)/g, ' $1 ')
            .replace(/var\(--[\w-]+\)/g, ' ')
            .replace(/color-mix\([^()]*\)/g, ' ');
        }
        const rest = flat
          .split(/[\s,]+/)
          .filter((word) => word !== '' && !ALLOWED_WORDS.test(word));
        if (rest.length > 0) odd.push(`${match[2]}: ${value}`);
      }
      expect(odd).toEqual([]);
    });
  }

  it('reads colour from at least a dozen theme variables', () => {
    const all = SHEETS.map((sheet) => sheet.css).join('\n');
    expect(new Set(all.match(/--vscode-[\w-]+/g)).size).toBeGreaterThan(12);
  });
});
