import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { installFlowStubs } from './flow-stubs.ts';
import { showFilterResults } from './filter-fixture.ts';

const box = (name: string): HTMLElement => screen.getByRole('checkbox', { name });
const text = (): string => document.body.textContent;

describe('the list with filters (F7, FR-015)', () => {
  beforeAll(installFlowStubs);
  afterEach(cleanup);

  it('shows everything while nothing is active', () => {
    showFilterResults('list');

    expect(text()).toContain('Shop.Idle');
    expect(text()).toContain('pending.example.invalid');
    expect(text()).toContain('Showing all 9 dependencies.');
  });

  it('hides applications and dependencies the filters leave out', () => {
    showFilterResults('list');

    fireEvent.click(box('Database'));

    expect(text()).toContain('orders-db.invalid/Orders');
    expect(text()).not.toContain('bus.example.invalid');
    expect(text()).not.toContain('Shop.Worker');
    expect(text()).not.toContain('Shop.Idle');
  });

  it('keeps Shared and Unattributed to what is shown', () => {
    showFilterResults('list');

    fireEvent.click(box('Database'));

    expect(text()).toContain('shared-db.invalid/Shared');
    expect(text()).not.toContain('LOOSE_URL');
  });

  it('hides entries not yet organised while a category is on, and does not count them', () => {
    showFilterResults('list');

    fireEvent.click(box('Database'));

    expect(text()).not.toContain('pending.example.invalid');
    expect(text()).toContain('Showing 2 of 9 dependencies.');
  });

  it('shows the reset line and returns to everything on reset', () => {
    showFilterResults('list');
    fireEvent.click(box('Database'));
    fireEvent.click(box('Cache'));
    fireEvent.click(box('Messaging'));
    fireEvent.click(box('Storage'));
    fireEvent.click(box('HTTP/API'));

    expect(text()).toContain('Showing 7 of 9 dependencies.');
    fireEvent.click(screen.getByRole('button', { name: 'Reset search and filters' }));
    expect(text()).toContain('Showing all 9 dependencies.');
  });

  it('keeps the filters when switching between graph and list', () => {
    showFilterResults('graph');
    fireEvent.click(box('Cache'));

    fireEvent.click(screen.getByRole('button', { name: 'List' }));

    expect((box('Cache') as HTMLInputElement).checked).toBe(true);
    expect(text()).toContain('Showing 1 of 9 dependencies.');
    expect(text()).not.toContain('Shop.Idle');
  });
});

describe('the list with the unclassified option (F7)', () => {
  beforeAll(installFlowStubs);
  afterEach(cleanup);

  it('leaves out unclassified dependencies and entries not yet organised, and brings them back', () => {
    showFilterResults('list');
    const option = (): HTMLElement =>
      screen.getByRole('checkbox', { name: 'Include Other / Unclassified' });

    fireEvent.click(option());
    expect(document.body.textContent).not.toContain('terms.example.invalid');
    expect(document.body.textContent).not.toContain('pending.example.invalid');
    expect(document.body.textContent).toContain('orders-db.invalid/Orders');

    fireEvent.click(option());
    expect(document.body.textContent).toContain('terms.example.invalid');
    expect(document.body.textContent).toContain('pending.example.invalid');
  });

  it('restores the option on a reset', () => {
    showFilterResults('list');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Include Other / Unclassified' }));

    fireEvent.click(screen.getByRole('button', { name: 'Reset search and filters' }));

    expect(
      screen.getByRole<HTMLInputElement>('checkbox', { name: 'Include Other / Unclassified' })
        .checked,
    ).toBe(true);
  });
});
