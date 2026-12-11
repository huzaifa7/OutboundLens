import { fireEvent, screen } from '@testing-library/react';
import type { ScanResultsPayload } from '@outboundlens/contracts';
import { node } from './graph-fixture.ts';
import { renderApp, summary } from './view-fixtures.ts';

/** Shows the graph of these results with one dependency selected. */
export function showInspector(payload: Partial<ScanResultsPayload>, dependencyId: string) {
  const app = renderApp('graph');
  app.status({ state: 'complete', summary });
  app.results(payload);
  fireEvent.click(node(dependencyId));
  return app;
}

export const inspector = (): HTMLElement =>
  screen.getByRole('region', { name: 'Dependency inspector' });

export const noInspector = (): boolean =>
  screen.queryByRole('region', { name: 'Dependency inspector' }) === null;

/** The evidence items, in the order shown. */
export const evidenceItems = (): HTMLElement[] => [
  ...inspector().querySelectorAll<HTMLElement>('li[data-finding-id]'),
];

export const text = (element: Element): string => element.textContent.replace(/\s+/g, ' ');
