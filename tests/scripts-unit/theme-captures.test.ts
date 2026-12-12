import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** The four themes the panel is held to (spec FR-019). */
const THEMES = ['light', 'dark', 'high-contrast-dark', 'high-contrast-light'] as const;

/** Variables the editor gives to a Webview itself, not to the workbench, so no capture holds them. */
const HOST_VARIABLES = new Set([
  '--vscode-font-family',
  '--vscode-font-size',
  '--vscode-font-weight',
  '--vscode-editor-font-family',
]);

interface Capture {
  theme: string;
  capturedFrom: string;
  variables: Record<string, string>;
}

const capture = (theme: string): Capture =>
  JSON.parse(readFileSync(join('tests', 'fixtures', 'themes', `${theme}.json`), 'utf8')) as Capture;

const used = (): string[] => {
  const names = new Set<string>();
  for (const file of ['styles.css', join('graph', 'graph.css')]) {
    const css = readFileSync(join('src', 'webview', 'src', file), 'utf8');
    for (const [name] of css.matchAll(/--vscode-[\w-]+/g)) names.add(name);
  }
  return [...names].sort();
};

describe('theme captures', () => {
  it('holds one capture for each of the four themes, and nothing else', () => {
    expect(readdirSync(join('tests', 'fixtures', 'themes')).sort()).toEqual(
      THEMES.map((theme) => `${theme}.json`).sort(),
    );
  });

  it.each(THEMES)('%s says where it came from and names itself', (theme) => {
    const held = capture(theme);
    expect(held.theme).toBe(theme);
    expect(held.capturedFrom).toMatch(/^VS Code \d+\.\d+\.\d+, \d{4}-\d{2}-\d{2}$/);
  });

  it('holds only variables the style sheets use', () => {
    const names = new Set(used());
    for (const theme of THEMES) {
      for (const name of Object.keys(capture(theme).variables)) expect(names, name).toContain(name);
    }
  });

  it('holds every variable the style sheets use, in at least one theme', () => {
    const missing = used().filter(
      (name) =>
        !HOST_VARIABLES.has(name) &&
        !THEMES.some((theme) => capture(theme).variables[name] !== undefined),
    );
    expect(missing).toEqual([]);
  });

  it('holds different colours for different themes', () => {
    const backgrounds = THEMES.map(
      (theme) => capture(theme).variables['--vscode-editor-background'],
    );
    expect(backgrounds.every((value) => typeof value === 'string')).toBe(true);
    expect(new Set(backgrounds).size).toBeGreaterThanOrEqual(3);
  });
});
