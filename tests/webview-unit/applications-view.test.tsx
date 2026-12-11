import { act, cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Application, Unassigned } from '@outboundlens/contracts';
import {
  announced,
  application,
  attribution,
  dependency,
  entries,
  owned,
  renderApp,
  section,
  setting,
  source,
  summary,
} from './view-fixtures.ts';

const X = 'e'.repeat(32);
const Y = 'f'.repeat(32);

const applications = (): HTMLElement => screen.getByRole('region', { name: /^Applications/ });

describe('applications', () => {
  afterEach(cleanup);

  it('lists each application with its name, type, project path and reason as text', () => {
    const { results } = renderApp();

    results({
      applications: [
        application(),
        application({
          id: 'b'.repeat(32),
          name: 'Shop.Jobs',
          kind: 'azure-functions',
          projectPath: 'src/Shop.Jobs/Shop.Jobs.csproj',
          rule: 'app.functions',
        }),
      ],
    });

    expect(within(applications()).getByRole('heading').textContent).toBe('Applications (2)');
    const [api, jobs] = [...applications().querySelectorAll('details')];
    expect(api?.querySelector('summary')?.textContent).toContain('Shop.Api');
    expect(api?.querySelector('summary')?.textContent).toContain('Web application or API');
    expect(api?.textContent).toContain('src/Shop.Api/Shop.Api.csproj');
    expect(api?.textContent).toContain('It uses the web project SDK.');
    expect(jobs?.querySelector('summary')?.textContent).toContain('Azure Functions app');
    expect(jobs?.textContent).toContain('It is an Azure Functions project.');
  });

  it.each<[Application['kind'], Application['rule'], string, string]>([
    ['worker', 'app.worker_sdk', 'Worker service', 'It uses the worker project SDK.'],
    ['desktop', 'app.windowed', 'Desktop application', 'It builds a windowed program.'],
    [
      'desktop',
      'app.desktop_ui',
      'Desktop application',
      'It builds a program with a desktop user interface.',
    ],
    ['console', 'app.exe', 'Console application', 'It builds an executable program.'],
  ])('names the type %s and explains %s', (kind, rule, type, reason) => {
    const { results } = renderApp();

    results({ applications: [application({ kind, rule })] });

    expect(applications().textContent).toContain(type);
    expect(applications().textContent).toContain(reason);
  });

  it('opens an application with its native disclosure control', () => {
    const { results } = renderApp();
    results({ applications: [application()] });

    const details = applications().querySelector('details');
    const control = details?.querySelector('summary');
    expect(details?.open).toBe(false);
    act(() => {
      control?.click();
    });

    // A native summary is focusable and answers Enter and Space without any script.
    expect(details?.open).toBe(true);
  });

  it('says when a finished scan found no application', () => {
    const { status } = renderApp();

    status({ state: 'complete', summary });

    expect(applications().textContent).toContain('No applications found.');
  });

  it('says nothing about applications before a scan has finished', () => {
    const { status } = renderApp();

    status({ state: 'running' });

    expect(screen.queryByRole('region', { name: /^Applications/ })).toBeNull();
  });

  it('shows the folder of an application when there is more than one', () => {
    const { results } = renderApp();

    results({ applications: [application({ workspaceFolder: 1 })], folderNames: ['a', 'billing'] });

    expect(applications().textContent).toContain('billing');
  });

  it('shows a name containing markup as plain text', () => {
    const { results } = renderApp();

    results({ applications: [application({ name: '<img src=x onerror=alert(1)>' })] });

    expect(applications().textContent).toContain('<img src=x onerror=alert(1)>');
    expect(applications().querySelector('img')).toBeNull();
  });
});

const NOTE =
  'A dependency listed under an application was found in its files or libraries. This does not show that the application calls it.';

const headings = (): string[] =>
  screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);

const unassigned = (over: Partial<Unassigned> = {}): Unassigned => ({
  dependencyId: X,
  status: 'unattributed',
  reason: 'no_owning_project',
  findingIds: [source().id],
  ...over,
});

const loose = (over: Partial<Unassigned> = {}) => ({
  sourceFindings: [source()],
  dependencies: [dependency(X)],
  unassigned: [unassigned(over)],
});

describe('the dependencies of an application', () => {
  afterEach(cleanup);

  it('are counted on the application and listed inside it', () => {
    const { results } = renderApp();

    results(owned([source()], [setting()]));

    expect(applications().querySelector('summary')?.textContent).toContain('2 dependencies');
    expect(entries(applications())).toHaveLength(2);
  });

  it('are counted in the singular when there is one', () => {
    const { results } = renderApp();

    results(owned([source()]));

    expect(applications().querySelector('summary')?.textContent).toContain('1 dependency');
  });

  it('are said to be none when it has none', () => {
    const { results } = renderApp();

    results({ applications: [application()] });

    expect(applications().querySelector('summary')?.textContent).toContain('0 dependencies');
    expect(applications().textContent).toContain('No dependencies found.');
  });

  it('say which library they come through', () => {
    const { results } = renderApp();
    const found = owned([source()]);

    results({
      ...found,
      attributions: found.attributions.map((a) => ({
        ...a,
        via: 'library' as const,
        library: 'Shop.Clients',
      })),
    });

    expect(entries(applications())[0]?.textContent).toContain('Through Shop.Clients');
  });

  it('come with a note that listing one does not show that it is called', () => {
    const { results } = renderApp();

    results(owned([source()]));

    expect(applications().textContent).toContain(NOTE);
  });

  it('grow as batches arrive and are replaced on reset', () => {
    const { results } = renderApp();
    results(owned([source()]));
    results({
      reset: false,
      sourceFindings: [source({ id: '2'.repeat(32) })],
      dependencies: [dependency(Y)],
      attributions: [attribution(Y, ['2'.repeat(32)])],
    });
    expect(entries(applications())).toHaveLength(2);

    results({});

    expect(screen.queryByRole('region')).toBeNull();
  });
});

describe('dependencies without an application', () => {
  afterEach(cleanup);

  it.each<[Unassigned['reason'], string]>([
    ['no_owning_project', 'No project contains this file.'],
    ['several_projects_in_folder', 'Several projects share its folder.'],
    ['library_not_referenced', 'Nothing runnable references its library.'],
    ['library_configuration', "It comes from a library's configuration file."],
    ['project_needs_review', 'It belongs to a project that needs review.'],
    ['tooling_project', 'It belongs to a tooling project.'],
    ['attribution_limit', 'The limit on relationships was reached.'],
  ])('are listed as unattributed with the reason %s', (reason, said) => {
    const { results } = renderApp();

    results(loose({ reason }));

    const listed = section(/^Unattributed \(1\)$/);
    expect(listed.textContent).toContain(said);
    expect(listed.textContent).toContain('orders.invalid');
    expect(within(listed).getByRole('button', { hidden: true })).toBeTruthy();
  });

  it('name the project concerned', () => {
    const { results } = renderApp();

    results(loose({ reason: 'tooling_project', project: 'Shop.Migrator' }));

    expect(section(/^Unattributed/).textContent).toContain('Project: Shop.Migrator');
  });

  it('are listed apart when shared', () => {
    const { results } = renderApp();

    results(loose({ status: 'shared', reason: 'library_shared', project: 'Shop.Clients' }));

    expect(section(/^Shared \(1\)$/).textContent).toContain(
      'Several projects use its library, but no application references it.',
    );
    expect(screen.queryByRole('region', { name: /^Unattributed/ })).toBeNull();
  });

  it('show a project name containing markup as plain text', () => {
    const { results } = renderApp();
    const markup = '<img src=x onerror=alert(1)>';

    results(loose({ reason: 'tooling_project', project: markup }));

    expect(section(/^Unattributed/).textContent).toContain(markup);
    expect(document.querySelector('img')).toBeNull();
  });
});

describe('the order of the sections', () => {
  afterEach(cleanup);

  it('shows only the sections that have something, besides applications and problems', () => {
    const { results } = renderApp();

    results(owned([source()]));

    expect(headings()).toEqual(['Applications (1)', 'Problems (0)']);
  });

  it('puts shared before unattributed and what is not yet organised after', () => {
    const { results, status } = renderApp();
    const ids = ['1', '2', '3'].map((c) => c.repeat(32));

    results({
      sourceFindings: ids.map((id) => source({ id })),
      dependencies: [dependency(X), dependency(Y)],
      unassigned: [
        unassigned({ dependencyId: X, findingIds: ids.slice(0, 1) as Unassigned['findingIds'] }),
        unassigned({
          dependencyId: Y,
          status: 'shared',
          reason: 'library_shared',
          findingIds: ids.slice(1, 2) as Unassigned['findingIds'],
        }),
      ],
    });
    status({ state: 'complete', summary });

    expect(headings()).toEqual([
      'Applications (0)',
      'Shared (1)',
      'Unattributed (1)',
      'Not yet organised (1)',
      'Problems (0)',
    ]);
  });

  it('lists what a cancelled scan found as not yet organised', () => {
    const { results, status } = renderApp();

    results({ findings: [setting()], sourceFindings: [source()] });
    status({ state: 'cancelled' });

    expect(headings()).toEqual(['Not yet organised (2)', 'Problems (0)']);
    const listed = section(/^Not yet organised/);
    expect(listed.textContent).toContain('orders-db.invalid/Orders');
    expect(listed.textContent).toContain('src/Api/Orders.cs:12');
    expect(announced()).toBe(
      'Scan cancelled: 0 applications, 0 dependencies, 0 shared or unattributed, 2 results not yet organised found before it stopped.',
    );
  });
});

describe('the announcement', () => {
  afterEach(cleanup);

  it('counts applications, dependencies and what no application has', () => {
    const { results, status } = renderApp();
    const found = owned([source()]);

    results({
      ...found,
      sourceFindings: [...found.sourceFindings, source({ id: '2'.repeat(32) })],
      dependencies: [...found.dependencies, dependency(X)],
      unassigned: [unassigned({ findingIds: ['2'.repeat(32)] })],
    });
    status({ state: 'complete', summary });

    expect(announced()).toBe(
      'Scan complete: 1 application, 2 dependencies, 1 shared or unattributed.',
    );
  });

  it('says there was nothing to scan only when there were no files of either kind', () => {
    const { status } = renderApp();

    status({
      state: 'complete',
      summary: { ...summary, configFilesFound: 0, sourceFilesFound: 0, findingCount: 0 },
    });
    expect(announced()).toBe('Scan complete: no configuration or source files found.');

    status({ state: 'complete', summary: { ...summary, configFilesFound: 0, findingCount: 0 } });
    expect(announced()).toBe(
      'Scan complete: 0 applications, 0 dependencies, 0 shared or unattributed.',
    );
  });
});
