import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { ReviewProject, Unassigned } from '@outboundlens/contracts';
import { dependency, renderApp, section, source } from './view-fixtures.ts';

const DEPENDENCY = 'e'.repeat(32);

const project = (over: Partial<ReviewProject> = {}): ReviewProject => ({
  id: 'b'.repeat(32),
  name: 'Shop.Host',
  workspaceFolder: 0,
  projectPath: 'src/Shop.Host/Shop.Host.csproj',
  reason: 'conditional_output_type',
  ...over,
});

const unassigned = (over: Partial<Unassigned>) => ({
  sourceFindings: [source()],
  dependencies: [dependency(DEPENDENCY)],
  unassigned: [
    {
      dependencyId: DEPENDENCY,
      status: 'unattributed' as const,
      reason: 'no_owning_project' as const,
      findingIds: [source().id] as Unassigned['findingIds'],
      ...over,
    },
  ],
});

const review = (): HTMLElement => section(/^Projects needing review/);

describe('projects needing review', () => {
  afterEach(cleanup);

  it.each<[ReviewProject['reason'], string]>([
    ['unreadable', 'Its project file could not be read.'],
    ['conditional_output_type', 'Its output type depends on a condition.'],
    ['conditional_tool_setting', 'Whether it is a tool depends on a condition.'],
    [
      'conditional_functions_setting',
      'Whether it is an Azure Functions project depends on a condition.',
    ],
    ['sdk_conflicts_with_output', 'Its SDK builds a program, but its output type is a library.'],
    ['legacy_web_project', 'It is a web project in the old format, which may not run by itself.'],
    ['output_type_not_read', 'Its output type may be set in a file that is not read.'],
    ['unknown_project_type', 'Its settings do not show what kind of project it is.'],
  ])('are listed with the name, path and reason %s', (reason, said) => {
    const { results } = renderApp();

    results({ reviewProjects: [project({ reason })] });

    expect(screen.getByRole('heading', { name: 'Projects needing review (1)' })).toBeTruthy();
    for (const text of ['Shop.Host', 'src/Shop.Host/Shop.Host.csproj', said]) {
      expect(review().textContent).toContain(text);
    }
  });

  it('are not shown as applications', () => {
    const { results } = renderApp();

    results({ reviewProjects: [project()] });

    expect(screen.queryByRole('region', { name: /^Applications/ })).toBeNull();
  });

  it('follow the unattributed dependencies', () => {
    const { results } = renderApp();

    results({ ...unassigned({}), reviewProjects: [project()] });

    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Unattributed (1)',
      'Projects needing review (1)',
      'Problems (0)',
    ]);
  });

  it('name their folder when there is more than one', () => {
    const { results } = renderApp();

    results({ reviewProjects: [project({ workspaceFolder: 1 })], folderNames: ['a', 'billing'] });

    expect(review().textContent).toContain('billing › src/Shop.Host/Shop.Host.csproj');
  });

  it('show a name containing markup as plain text', () => {
    const { results } = renderApp();
    const markup = '<img src=x onerror=alert(1)>';

    results({ reviewProjects: [project({ name: markup, projectPath: markup })] });

    expect(review().textContent).toContain(markup);
    expect(document.querySelector('img')).toBeNull();
  });
});

describe('why a dependency has no application (spec User Story 4)', () => {
  afterEach(cleanup);

  it.each<[string, Unassigned['reason'], string]>([
    ['2: folder', 'several_projects_in_folder', 'Several projects share its folder.'],
    ['2: no project', 'no_owning_project', 'No project contains this file.'],
    ['5: tool', 'tooling_project', 'It belongs to a tooling project.'],
    [
      '6: library setting',
      'library_configuration',
      "It comes from a library's configuration file.",
    ],
    ['7: unused library', 'library_not_referenced', 'Nothing runnable references its library.'],
    ['review', 'project_needs_review', 'It belongs to a project that needs review.'],
    ['8: limit', 'attribution_limit', 'The limit on relationships was reached.'],
  ])('scenario %s', (_scenario, reason, said) => {
    const { results } = renderApp();

    results(unassigned({ reason, project: 'Shop.Tool' }));

    const listed = section(/^Unattributed \(1\)$/).textContent;
    expect(listed).toContain(said);
    expect(listed).toContain('Project: Shop.Tool');
  });

  it('scenario 4: shared, saying that no application references the library', () => {
    const { results } = renderApp();

    results(unassigned({ status: 'shared', reason: 'library_shared', project: 'Shop.Common' }));

    const listed = section(/^Shared \(1\)$/).textContent;
    expect(listed).toContain('Several projects use its library, but no application references it.');
    expect(listed).toContain('Project: Shop.Common');
  });
});
