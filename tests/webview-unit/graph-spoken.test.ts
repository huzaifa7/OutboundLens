import { describe, expect, it } from 'vitest';
import type { GraphDescription } from '../../src/webview/src/graph/describe.ts';
import { spokenDescriptions } from '../../src/webview/src/graph/spoken.ts';

const application = (id: string, name: string) => ({ id, name, kinds: 'Worker service' });
const dependency = (id: string, name: string) => ({
  id,
  name,
  category: 'database' as const,
  status: 'confirmed' as const,
  reasons: [],
});

function graph(over: Partial<GraphDescription>): GraphDescription {
  return { applications: [], dependencies: [], lines: [], categories: [], ...over };
}

/** One application joined to this many dependencies, named dep01, dep02 and so on. */
function fan(count: number): GraphDescription {
  const names = Array.from({ length: count }, (_, i) => `dep${String(i + 1).padStart(2, '0')}`);
  return graph({
    applications: [application('a', 'Api')],
    dependencies: names.map((name) => dependency(name, name)),
    lines: names.map((name) => ({ applicationId: 'a', dependencyId: name, indirect: false })),
  });
}

describe('spoken description of a node', () => {
  it('says what an application uses, marking the indirect ones', () => {
    const spoken = spokenDescriptions(
      graph({
        applications: [application('a', 'Api')],
        dependencies: [dependency('x', 'orders'), dependency('y', 'cache')],
        lines: [
          { applicationId: 'a', dependencyId: 'x', indirect: false },
          { applicationId: 'a', dependencyId: 'y', indirect: true },
        ],
      }),
    );

    expect(spoken.get('a')).toBe('Api, application, uses cache indirectly, orders');
    expect(spoken.get('y')).toBe('cache, dependency, Database, confirmed, used by Api indirectly');
  });

  it('says the product, status and ownership of a dependency', () => {
    const spoken = spokenDescriptions(
      graph({
        dependencies: [
          {
            ...dependency('x', 'orders'),
            product: 'postgresql',
            status: 'inferred',
            unowned: 'shared',
          },
          { ...dependency('y', 'queue'), status: 'unresolved', unowned: 'unattributed' },
        ],
      }),
    );

    expect(spoken.get('x')).toBe(
      'orders, dependency, Database, PostgreSQL, inferred, shared, no connections',
    );
    expect(spoken.get('y')).toBe(
      'queue, dependency, Database, unresolved, unattributed, no connections',
    );
  });

  it('says what tells apart nodes that would otherwise sound the same', () => {
    const spoken = spokenDescriptions(
      graph({
        applications: [{ ...application('a', 'Api'), detail: 'src/Api/Api.csproj' }],
        dependencies: [
          { ...dependency('x', 'orders'), detail: 'src/appsettings.json:12' },
          { ...dependency('y', 'orders'), detail: 'src/appsettings.json:23' },
        ],
      }),
    );

    expect(spoken.get('a')).toBe('Api, application, in src/Api/Api.csproj, no connections');
    expect(spoken.get('x')).toBe(
      'orders, dependency, Database, confirmed, found in src/appsettings.json:12, no connections',
    );
    expect(spoken.get('y')).toContain('found in src/appsettings.json:23');
  });

  it('says an application has no connections', () => {
    const spoken = spokenDescriptions(graph({ applications: [application('a', 'Api')] }));

    expect(spoken.get('a')).toBe('Api, application, no connections');
  });

  it('names exactly ten connections', () => {
    const spoken = spokenDescriptions(fan(10)).get('a');

    expect(spoken).toContain('dep10');
    expect(spoken).not.toContain('more');
  });

  it.each([
    [11, 'and 1 more'],
    [25, 'and 15 more'],
  ])('names ten of %i connections, then says "%s"', (count, ending) => {
    const spoken = spokenDescriptions(fan(count)).get('a');

    expect(spoken?.endsWith(`dep10, ${ending}`)).toBe(true);
    expect(spoken).not.toContain('dep11');
  });
});
