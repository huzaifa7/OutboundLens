import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { installFlowStubs } from './flow-stubs.ts';
import {
  application,
  attribution,
  dependency,
  renderApp,
  setting,
  summary,
} from './view-fixtures.ts';

const DB = 'd'.repeat(32);
const CACHE = 'e'.repeat(32);

function shown(): void {
  const app = renderApp('graph');
  app.status({ state: 'complete', summary });
  app.results({
    applications: [application()],
    dependencies: [
      dependency(CACHE, { category: 'cache' }),
      dependency(DB, { category: 'database' }),
    ],
    findings: [setting(), setting({ id: '2'.repeat(32), label: 'cache.invalid' })],
    attributions: [attribution(DB, [setting().id]), attribution(CACHE, ['2'.repeat(32)])],
  });
}

const legend = (): HTMLElement => screen.getByRole('list', { name: 'Legend' });
const rows = (): string[] =>
  within(legend())
    .getAllByRole('listitem')
    .map((row) => row.textContent);

describe('graph legend', () => {
  beforeAll(installFlowStubs);
  afterEach(cleanup);

  it('explains the categories present, in order, and every other mark', () => {
    shown();

    expect(rows()).toEqual([
      'Database',
      'Cache',
      'Application',
      'Dependency',
      'Solid line: found in the application’s own files',
      'Dashed line: only through a library or a matched setting name',
      'Inferred: worked out from indirect evidence',
      'Unresolved: the target could not be determined',
      'Shared or unattributed: no one application can be shown to have it',
    ]);
  });

  it('does not rely on colour to name a category', () => {
    shown();

    const [database] = within(legend()).getAllByRole('listitem');

    expect(database?.querySelector('.swatch-database')?.getAttribute('aria-hidden')).toBe('true');
    expect(database?.textContent).toBe('Database');
  });

  it('can be hidden and shown again', () => {
    shown();

    fireEvent.click(screen.getByRole('button', { name: 'Hide legend' }));

    expect(screen.queryByRole('list', { name: 'Legend' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Show legend' }));

    expect(legend()).toBeTruthy();
  });
});
