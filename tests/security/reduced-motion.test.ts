import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (file: string): string => readFileSync(join('src', 'webview', 'src', file), 'utf8');
const styles = read('styles.css');
const graphCss = read('graph/graph.css');
const actions = read('graph/actions.ts');
const canvas = read('graph/GraphCanvas.tsx');

/** The text of the first `@media (prefers-reduced-motion: reduce)` block, braces balanced. */
function reducedBlock(css: string): string | undefined {
  const start = css.search(/@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)/);
  if (start < 0) return undefined;
  const open = css.indexOf('{', start);
  let depth = 0;
  for (let at = open; at < css.length; at += 1) {
    if (css[at] === '{') depth += 1;
    if (css[at] === '}') depth -= 1;
    if (depth === 0) return css.slice(open + 1, at);
  }
  return undefined;
}

describe('reduced motion (FR-018)', () => {
  it('turns animation and transition off for everything when the developer asks for less motion', () => {
    const block = reducedBlock(styles);
    expect(block, 'no prefers-reduced-motion block in styles.css').toBeDefined();
    expect(block).toMatch(/animation(-duration)?\s*:\s*(none|0s)/);
    expect(block).toMatch(/transition(-duration)?\s*:\s*(none|0s)/);
    expect(block).toMatch(/\*/);
  });

  it('declares no animation or transition outside that block', () => {
    for (const [name, css] of [
      ['styles.css', styles],
      ['graph.css', graphCss],
    ] as const) {
      const block = reducedBlock(css);
      const outside = block === undefined ? css : css.replace(block, '');
      expect(outside, name).not.toMatch(/(^|[\s;{])(animation|transition)[\w-]*\s*:\s*(?!none|0s)/);
    }
  });

  it('draws no edge as animated and gives the fit-to-view call no duration', () => {
    expect(canvas).not.toMatch(/animated\s*:\s*true|\banimated\b\s*(?=[}>/\s]*\/?>)/);
    expect(actions).not.toMatch(/duration/);
    expect(canvas).not.toMatch(/duration/);
  });
});
