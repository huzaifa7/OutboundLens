import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { installFlowStubs } from './render-helpers.ts';
import { RESULTS, WEB, node } from '../webview-unit/graph-fixture.ts';
import { renderApp, summary } from '../webview-unit/view-fixtures.ts';

beforeAll(installFlowStubs);
afterEach(cleanup);

const read = (file: string): string => readFileSync(join('src', 'webview', 'src', file), 'utf8');
const css = `${read('styles.css')}\n${read('graph/graph.css')}`;

/** Everything on the page that can take focus with the keyboard. */
const tabbable = (): HTMLElement[] =>
  [
    ...document.querySelectorAll<HTMLElement>(
      'a[href], button, input, select, textarea, summary, [tabindex]',
    ),
  ].filter((element) => {
    const index = element.getAttribute('tabindex');
    return index === null || Number(index) >= 0;
  });

/** Selectors of rules that give a focus mark: the selector without its focus pseudo-class. */
const marked = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)]
  .filter(([, selector]) => /:focus(-visible)?\b/.test(selector ?? ''))
  .filter(([, , body]) => /outline|box-shadow|border/.test(body ?? ''))
  .flatMap(([, selector]) => (selector ?? '').split(','))
  .map((selector) => selector.replace(/:focus(-visible)?\b/g, '').trim())
  .filter((selector) => selector !== '');

describe('a visible focus mark for everything that can take focus (FR-014)', () => {
  it('reads focus rules from the style sheets', () => {
    expect(marked.length).toBeGreaterThan(4);
  });

  it('has a rule for every kind of thing that can take focus, in every view', () => {
    const app = renderApp('graph');
    app.status({ state: 'complete', summary });
    app.results(RESULTS);
    const seen = new Set<HTMLElement>(tabbable());
    fireEvent.click(node(WEB));
    for (const element of tabbable()) seen.add(element);
    fireEvent.click(screen.getByRole('button', { name: 'List' }));
    for (const element of tabbable()) seen.add(element);
    app.status({ state: 'running' });
    for (const element of tabbable()) seen.add(element);

    const unmarked = [...seen].filter(
      (element) => !marked.some((selector) => element.matches(selector)),
    );
    expect(
      unmarked.map((element) => `${element.tagName.toLowerCase()}.${element.className}`),
    ).toEqual([]);
    expect(seen.size).toBeGreaterThan(10);
  });

  it('never removes the outline without giving another mark', () => {
    for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      if (!/outline\s*:\s*(none|0)\b/.test(body ?? '')) continue;
      // Allowed only where something else (a ring, a border) marks focus in the same rule.
      expect(
        /box-shadow|border|background/.test(body ?? '') || /:focus-visible/.test(selector ?? ''),
        `${(selector ?? '').trim()} removes the outline`,
      ).toBe(true);
    }
  });
});
