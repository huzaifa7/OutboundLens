import { act, fireEvent, screen } from '@testing-library/react';
import type { ScanResultsPayload } from '@outboundlens/contracts';
import { installFlowStubs } from '../webview-unit/flow-stubs.ts';
import { node } from '../webview-unit/graph-fixture.ts';
import { renderApp, summary } from '../webview-unit/view-fixtures.ts';
import { resultsFrom, type Form } from './generated-results.ts';
import type { HostileString } from './hostile-corpus.ts';

export { installFlowStubs };

/** The ids `resultsFrom` gives its two dependencies. */
export const FIRST_DEPENDENCY = '0'.repeat(30) + '14';
export const SECOND_DEPENDENCY = '0'.repeat(30) + '15';

/** The element tree without any text or attribute value: tags, nesting and attribute names. */
export function skeleton(root: Element): string {
  const walk = (element: Element): string => {
    const names = element
      .getAttributeNames()
      .sort()
      .map((name) => name)
      .join(',');
    const children: string[] = [];
    for (const child of element.childNodes) {
      if (child.nodeType === 1) children.push(walk(child as Element));
      else if (child.nodeType === 3 && (child.textContent ?? '').trim() !== '') children.push('#');
    }
    return `<${element.tagName.toLowerCase()} ${names}>${children.join('')}</>`;
  };
  return walk(root);
}

/** Every attribute of every element, as `tag@name=value`. */
export function attributesOf(root: Element): { tag: string; name: string; value: string }[] {
  const found: { tag: string; name: string; value: string }[] = [];
  for (const element of [root, ...root.querySelectorAll('*')]) {
    for (const name of element.getAttributeNames()) {
      found.push({
        tag: element.tagName.toLowerCase(),
        name,
        value: element.getAttribute(name) ?? '',
      });
    }
  }
  return found;
}

/** Everything a reader could be told: text content plus the text labels the product sets. */
export function readableText(root: Element): string {
  const labels = [...root.querySelectorAll('[aria-label],[title],[aria-description]')].flatMap(
    (element) => [
      element.getAttribute('aria-label') ?? '',
      element.getAttribute('title') ?? '',
      element.getAttribute('aria-description') ?? '',
    ],
  );
  return [root.textContent, ...labels].join('\n');
}

export interface Shown {
  readonly view: string;
  readonly root: Element;
}

/** One state of the panel, captured while it is mounted. */
export type Capture = (shown: Shown) => void;

/** Shows the panel with these results and reports each view and state to `capture`. */
export function showAllViews(
  entry: HostileString,
  form: Form,
  capture: Capture,
  results: ScanResultsPayload = resultsFrom(entry, form),
): void {
  const app = renderApp('graph');
  const here = (view: string): void => {
    capture({ view, root: document.body });
  };

  // A hostile search text, held as the saved graph view's filter.
  act(() => {
    app.vscode.deliver({
      protocolVersion: '1.8',
      type: 'host/graphView',
      payload: {
        view: 'graph',
        moved: [],
        filters: {
          search:
            form === 'hostile'
              ? entry.value.slice(0, 500)
              : 'a'.repeat(Math.min(500, entry.value.length)),
        },
      },
    });
  });
  app.status({ state: 'complete', summary });
  app.results(results);
  here('graph');

  fireEvent.click(node(FIRST_DEPENDENCY));
  here('inspector');
  fireEvent.click(node(SECOND_DEPENDENCY));
  here('inspector-unattributed');

  fireEvent.click(screen.getByRole('button', { name: 'List' }));
  here('list');

  const failedText = results.diagnostics[0]?.message ?? 'failed';
  app.status({
    state: 'failed',
    diagnostic: {
      code: 'extension.hostile_text',
      severity: 'error',
      message: failedText,
      source: 'extension',
    },
  });
  here('status-failed');

  app.status({ state: 'complete', summary, outOfDate: true, resultsAt: new Date().toISOString() });
  here('notice-out-of-date');
}
