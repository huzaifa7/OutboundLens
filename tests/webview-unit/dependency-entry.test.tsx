import { act, cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import type { ConfigurationFinding, SourceFinding } from '@outboundlens/contracts';
import {
  application,
  attribution,
  dependency,
  entries,
  opened,
  owned,
  renderApp,
  section,
  setting,
  source,
} from './view-fixtures.ts';

const X = 'e'.repeat(32);

const applications = (): HTMLElement => section(/^Applications/);

const entry = (): HTMLElement => {
  const [only, ...others] = entries(applications());
  expect(others).toEqual([]);
  if (!only) throw new Error('no dependency is shown');
  return only;
};

const text = (): string => entry().textContent;

/** Renders one application with one dependency evidenced by these findings. */
function shown(...findings: (ConfigurationFinding | SourceFinding)[]) {
  const app = renderApp();
  app.results(owned(findings));
  return app;
}

describe('a dependency found in configuration', () => {
  afterEach(cleanup);

  it('shows every detail', () => {
    shown(setting({ environmentVariant: 'Production' }));

    for (const detail of [
      'orders-db.invalid/Orders',
      'Connection string',
      'Confirmed',
      'From configuration',
      'Server=orders-db.invalid;Database=Orders;Password=***',
      'src/Api/appsettings.json:7',
      'ConnectionStrings:OrdersDb',
      'Production',
    ]) {
      expect(text()).toContain(detail);
    }
    expect(text()).not.toContain('Local');
    expect(text()).not.toContain('Git-ignored');
  });

  it('marks local, Git-ignored and inferred findings in words, not only by style', () => {
    shown(setting({ isLocal: true, isGitIgnored: true, status: 'inferred' }));

    for (const tag of ['Local', 'Git-ignored', 'Inferred']) expect(text()).toContain(tag);
  });

  it('says what an unresolved value refers to, with the name only when there is one', () => {
    shown(
      setting({
        status: 'unresolved',
        kind: 'unknown',
        references: [
          { type: 'environment_variable', name: 'API_URL' },
          { type: 'placeholder' },
          { type: 'secret_store', name: 'Key Vault reference' },
        ],
      }),
    );

    expect(text()).toContain('Unresolved');
    expect(text()).toContain(
      'Refers to: environment variable API_URL, placeholder, secret store Key Vault reference',
    );
  });

  it('shows the value of each piece of evidence that writes it differently', () => {
    shown(
      setting({ maskedValue: 'Server=orders-db.invalid;Password=***' }),
      setting({ id: '2'.repeat(32), maskedValue: 'Data Source=orders-db.invalid' }),
    );

    expect(text()).toContain('Server=orders-db.invalid;Password=***');
    expect(text()).toContain('Data Source=orders-db.invalid');
  });

  it('names the folder only when there is more than one', () => {
    const { results } = shown(setting());
    expect(text()).not.toContain('shop ›');

    results({ ...owned([setting({ workspaceFolder: 1 })]), folderNames: ['shop', 'billing'] });

    expect(text()).toContain('billing › src/Api/appsettings.json:7');
  });
});

describe('a dependency found in source code', () => {
  afterEach(cleanup);

  it('shows the label, category, status, value and where the reference is', () => {
    shown(source());

    for (const detail of [
      'orders.invalid',
      'HTTP API',
      'Confirmed',
      'From source',
      'https://orders.invalid/v1',
      'src/Api/Orders.cs:12',
      'OrdersClient.Configure',
      'HttpClient.BaseAddress',
    ]) {
      expect(text()).toContain(detail);
    }
    expect(text()).not.toContain('Local');
    expect(text()).not.toContain('Git-ignored');
    expect(text()).not.toContain('Through');
  });

  it.each<[SourceFinding['category'], string]>([
    ['database', 'Database'],
    ['messaging', 'Messaging'],
    ['cache', 'Cache'],
    ['storage', 'Storage'],
    ['other', 'Unknown'],
  ])('names the category %s as %s', (category, name) => {
    shown(source({ category }));

    expect(text()).toContain(name);
  });

  it('marks local, Git-ignored and inferred references in words', () => {
    shown(source({ status: 'inferred', isLocal: true, isGitIgnored: true }));

    for (const tag of ['Inferred', 'Local', 'Git-ignored']) expect(text()).toContain(tag);
  });

  it('calls the dependency local or Git-ignored only when every piece of evidence is', () => {
    const marked = { isLocal: true, isGitIgnored: true };
    const { results } = shown(source(marked), source({ id: '2'.repeat(32) }));
    const heading = (): string => entry().querySelector('summary')?.textContent ?? '';
    expect(heading()).not.toContain('Local');
    expect(heading()).not.toContain('Git-ignored');

    results(owned([source(marked), source({ id: '2'.repeat(32), ...marked })]));

    expect(heading()).toContain('Local');
    expect(heading()).toContain('Git-ignored');
  });

  it.each<[NonNullable<SourceFinding['reference']>, string]>([
    [{ type: 'configuration_key', name: 'Orders:Url' }, 'Refers to: configuration key Orders:Url'],
    [
      { type: 'environment_variable', name: 'ORDERS_URL' },
      'Refers to: environment variable ORDERS_URL',
    ],
    [{ type: 'expression' }, 'Refers to: a value set elsewhere in the code'],
  ])('says what an unresolved reference points at', (reference, said) => {
    shown(source({ status: 'unresolved', literalType: 'none', maskedValue: '', reference }));

    expect(text()).toContain(said);
    expect(text()).toContain('Unresolved');
    expect(entry().querySelector('code')).toBeNull();
  });

  it('omits the class and method when the analyzer does not give them', () => {
    const bare = source();
    delete bare.containingType;
    delete bare.containingMember;

    shown(bare);

    expect(text()).not.toContain('OrdersClient');
  });

  it('names the folder only when there is more than one', () => {
    const { results } = shown(source());
    expect(text()).not.toContain('shop ›');

    results({ ...owned([source({ workspaceFolder: 1 })]), folderNames: ['shop', 'billing'] });

    expect(text()).toContain('billing › src/Api/Orders.cs:12');
  });

  it('says which library it comes through', () => {
    const { results } = renderApp();

    results({
      applications: [application()],
      sourceFindings: [source()],
      dependencies: [dependency(X)],
      attributions: [attribution(X, [source().id], { via: 'library', library: 'Shop.Clients' })],
    });

    expect(text()).toContain('Through Shop.Clients');
  });

  it('opens an occurrence from a button, sending ids only', () => {
    const { vscode } = shown(source());

    const button = within(entry()).getByRole('button', {
      name: /src\/Api\/Orders\.cs:12/,
      hidden: true,
    });
    expect(button.textContent).toBe(
      'src/Api/Orders.cs:12 · OrdersClient.Configure · HttpClient.BaseAddress',
    );
    expect(button.getAttribute('type')).toBe('button');
    act(() => {
      button.click();
    });

    expect(opened(vscode)).toEqual([
      {
        protocolVersion: '1.3',
        type: 'webview/openSource',
        payload: { workspaceFolder: 0, findingId: source().id, target: 'use' },
      },
    ]);
  });

  it('opens a source location by keyboard alone', async () => {
    const user = userEvent.setup();
    const { vscode } = shown(source());
    act(() => {
      applications().querySelector('summary')?.click();
    });

    screen.getByRole('button', { name: /src\/Api\/Orders\.cs:12/ }).focus();
    await user.keyboard('{Enter}');

    expect(opened(vscode)).toMatchObject([{ payload: { target: 'use' } }]);
  });

  it('offers the declaration when the value is written somewhere else', () => {
    const { vscode } = shown(
      source({ declaredAt: { filePath: 'src/Api/Endpoints.cs', line: 3, column: 41 } }),
    );

    act(() => {
      within(entry())
        .getByRole('button', { name: 'Declared at src/Api/Endpoints.cs:3', hidden: true })
        .click();
    });

    expect(opened(vscode)).toMatchObject([{ payload: { target: 'declaration' } }]);
  });

  it('has no declaration button for a value written where it is used', () => {
    shown(source());

    expect(
      within(entry()).queryByRole('button', { name: /^Declared at/, hidden: true }),
    ).toBeNull();
  });

  it('renders text from the repository as text, never as markup', () => {
    const markup = '<img src=x onerror="alert(1)">';
    const { results } = renderApp();

    results({
      ...owned(
        [source({ label: markup, containingType: markup })],
        [
          setting({
            label: markup,
            maskedValue: markup,
            configKeyPath: markup,
            environmentVariant: markup,
            location: { filePath: markup, line: 1 },
          }),
        ],
      ),
      folderNames: [markup, 'b'],
    });

    expect(document.querySelector('img')).toBeNull();
    expect(entries(applications())).toHaveLength(2);
    for (const item of entries(applications())) expect(item.textContent).toContain(markup);
  });

  it('shows a library name containing markup as plain text', () => {
    const markup = '<img src=x onerror=alert(1)>';
    const { results } = renderApp();

    results({
      applications: [application()],
      sourceFindings: [source()],
      dependencies: [dependency(X)],
      attributions: [attribution(X, [source().id], { via: 'library', library: markup })],
    });

    expect(text()).toContain(`Through ${markup}`);
    expect(document.querySelector('img')).toBeNull();
  });
});

describe('a dependency referred to several times', () => {
  afterEach(cleanup);

  const repeated = [
    source({ id: 'a'.repeat(32) }),
    source({
      id: 'b'.repeat(32),
      location: { filePath: 'src/Api/Refunds.cs', line: 40, column: 9 },
    }),
  ];

  it('is one entry with a count and a button for every occurrence', () => {
    const { vscode } = shown(...repeated);

    expect(text()).toContain('2 occurrences');
    const buttons = within(entry()).getAllByRole('button', { hidden: true });
    expect(buttons.map((b) => b.textContent.split(' · ')[0])).toEqual([
      'src/Api/Orders.cs:12',
      'src/Api/Refunds.cs:40',
    ]);
    act(() => {
      buttons[1]?.click();
    });
    expect(opened(vscode)).toMatchObject([{ payload: { findingId: 'b'.repeat(32) } }]);
  });

  it('is closed until opened, and is a native disclosure', () => {
    shown(...repeated);

    const disclosure = entry().querySelector('details');
    expect(disclosure?.open).toBe(false);
    expect(disclosure?.querySelector('summary')?.textContent).toContain('orders.invalid');
  });

  it('shows a single occurrence without having to open it', () => {
    shown(source());

    expect(entry().querySelector('details')?.open).toBe(true);
    expect(text()).toContain('1 occurrence');
  });
});
