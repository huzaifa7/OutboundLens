import { describe, expect, it } from 'vitest';
import { describeGraph } from '../../src/webview/src/graph/describe.ts';
import {
  buildSearchIndex,
  filterOrganised,
  FILTER_CATEGORIES,
  indication,
  isActive,
  needle,
  shownSet,
  type FilterCategory,
  type FilterState,
} from '../../src/webview/src/graph/filters.ts';
import { organise } from '../../src/webview/src/results/organise.ts';
import { APP, DEP, graph, RESULTS } from './filter-fixture.ts';

/** What is shown under a filter state: data-model.md Shown set and Rules (F7). */
const shown = (filters: FilterState) => shownSet(graph(), filters);
const ids = (set: ReadonlySet<string>): string[] => [...set].sort();

describe('isActive', () => {
  it.each<[string, FilterState, boolean]>([
    ['the initial state', {}, false],
    ['no categories', { categories: [] }, false],
    ['the option left on', { excludeUnclassified: false }, false],
    ['a search of only spaces', { search: '   ' }, false],
    ['a category', { categories: ['cache'] }, true],
    ['the option off', { excludeUnclassified: true }, true],
    ['a search', { search: 'x' }, true],
  ])('%s', (_name, filters, active) => {
    expect(isActive(filters)).toBe(active);
  });
});

describe('shownSet, by category (FR-001, FR-002)', () => {
  it('shows everything when nothing is active', () => {
    const result = shown({});

    expect(result.dependencies.size).toBe(9);
    expect(result.applications.size).toBe(3);
    expect(result.total).toBe(9);
    expect(result.shown).toBe(9);
    expect(result.hiddenApplications).toBe(0);
  });

  it('keeps an application that has no dependency when nothing is active', () => {
    expect(shown({}).applications.has(APP.idle.id)).toBe(true);
  });

  it('shows only the dependencies of the categories turned on', () => {
    expect(ids(shown({ categories: ['database'] }).dependencies)).toEqual(
      [DEP.db, DEP.shared].sort(),
    );
    expect(ids(shown({ categories: ['database', 'messaging'] }).dependencies)).toEqual(
      [DEP.db, DEP.shared, DEP.messaging].sort(),
    );
    expect(ids(shown({ categories: ['storage'] }).dependencies)).toEqual([DEP.storage]);
  });

  it('never shows an unclassified dependency while a category is on (FR-002)', () => {
    for (const category of ['http-api', 'database', 'messaging', 'cache', 'storage'] as const) {
      const { dependencies } = shown({ categories: [category] });
      expect(dependencies.has(DEP.terms)).toBe(false);
      expect(dependencies.has(DEP.loose)).toBe(false);
    }
  });

  it('shows two dependencies that look the same as two', () => {
    expect(ids(shown({ categories: ['http-api'] }).dependencies)).toEqual(
      [DEP.web, DEP.twin].sort(),
    );
  });

  it('treats an empty list of categories as none being on', () => {
    expect(shown({ categories: [] }).dependencies.size).toBe(9);
  });

  it('counts what is shown out of what there is', () => {
    const result = shown({ categories: ['database'] });

    expect(result.shown).toBe(2);
    expect(result.total).toBe(9);
  });
});

describe('shownSet, applications (FR-014)', () => {
  it('hides an application that no shown dependency connects to', () => {
    const result = shown({ categories: ['database'] });

    expect(ids(result.applications)).toEqual([APP.api.id]);
    expect(result.hiddenApplications).toBe(2);
  });

  it('keeps an application with a shown dependency, and hides one with none', () => {
    const result = shown({ categories: ['storage'] });

    expect(ids(result.applications)).toEqual([APP.worker.id]);
  });

  it('hides an application that has no dependency whenever anything is active', () => {
    expect(shown({ categories: ['http-api'] }).applications.has(APP.idle.id)).toBe(false);
  });

  it('keeps an application whose dependency is shown through another application too', () => {
    // `web` is in both the API and the worker.
    expect(ids(shown({ categories: ['http-api'] }).applications)).toEqual(
      [APP.api.id, APP.worker.id].sort(),
    );
  });
});

describe('shownSet, categories with none (FR-010)', () => {
  it('says which categories the results hold no dependency of', () => {
    expect([...shown({}).empty]).toEqual([]);

    const without = describeGraph({
      ...RESULTS,
      dependencies: RESULTS.dependencies.filter((d) => d.category !== 'cache'),
      attributions: RESULTS.attributions.filter((a) => a.dependencyId !== DEP.cache),
      findings: RESULTS.findings.filter((f) => f.id !== DEP.cache),
    });

    expect([...shownSet(without, {}).empty]).toEqual(['cache']);
  });
});

/** The search index of the fixture, and what a search finds in it (F7 data-model.md Search index). */
const organised = () => organise({ ...RESULTS, unassigned: RESULTS.unassigned });
const index = () => buildSearchIndex(organised());
const find = (search: string, more: FilterState = {}) =>
  ids(shownSet(graph(), { ...more, search }, index()).dependencies);

describe('the search (FR-003, FR-004)', () => {
  it('finds a dependency by part of its name', () => {
    expect(find('orders-db')).toEqual([DEP.db]);
  });

  it('finds every dependency that has the same name', () => {
    expect(find('alpha.example')).toEqual([DEP.web, DEP.twin].sort());
  });

  it('finds by the address the inspector shows, and not by the rest of the value', () => {
    expect(find('https://alpha.example.invalid/v1')).toEqual([DEP.web]);
    expect(find('amqp://bus')).toEqual([DEP.messaging]);
  });

  it('finds by the path of any piece of evidence, in any application or none', () => {
    expect(find('worker/appsettings')).toEqual([DEP.web]);
    expect(find('clients/alphaclient')).toEqual([DEP.web]);
    expect(find('lib/shared')).toEqual([DEP.shared]);
    expect(find('loose/')).toEqual([DEP.loose]);
  });

  it('treats a backslash and a slash alike, and ignores case', () => {
    expect(find('SRC\\Api\\Terms')).toEqual([DEP.terms]);
    expect(find('src/api/data/ORDERS')).toEqual([DEP.cache, DEP.db].sort());
  });

  it('ignores spaces at the ends, and only spaces is no search', () => {
    expect(find('  orders-db  ')).toEqual([DEP.db]);
    expect(find('   ')).toHaveLength(9);
    expect(isActive({ search: '   ' })).toBe(false);
  });

  it('takes the text as a fragment, not a pattern, and does not split words', () => {
    expect(find('.*')).toEqual([]);
    expect(find('(')).toEqual([]);
    expect(find('orders db')).toEqual([]);
  });

  it('does not match the name of an application, or what the inspector does not show', () => {
    expect(find('Shop.Api')).toEqual([]);
    // Only what is displayed can be found: the masked address, never the withheld value.
    expect(find('Password=***')).toEqual([DEP.db]);
    expect(find('Password=hunter2')).toEqual([]);
  });

  it('never finds the planted secret', () => {
    expect(find('OUTBOUNDLENS_CANARY')).toEqual([]);
  });

  it('cuts text longer than 500 characters to 500', () => {
    const long = `orders-db${'x'.repeat(600)}`;
    expect(needle({ search: long })).toHaveLength(500);
    expect(find('orders-db')).toEqual([DEP.db]);
    expect(find(long)).toEqual([]);
  });

  it('hides an application that no shown dependency connects to', () => {
    const result = shownSet(graph(), { search: 'orders-db' }, index());

    expect(ids(result.applications)).toEqual([APP.api.id]);
    expect(result.hiddenApplications).toBe(2);
  });

  it('combines with the categories', () => {
    expect(find('alpha.example', { categories: ['database'] })).toEqual([]);
    expect(find('db', { categories: ['database'] })).toEqual([DEP.db, DEP.shared].sort());
  });

  it('matches an unclassified dependency only when no category is on', () => {
    expect(find('terms.example')).toEqual([DEP.terms]);
    expect(find('terms.example', { categories: ['http-api'] })).toEqual([]);
  });

  it('matches entries not yet organised on label, value and path', () => {
    const left = (search: string) =>
      filterOrganised(organised(), { search }, shownSet(graph(), { search }, index()), index())
        .notYetOrganised.length;

    expect(left('pending.example')).toBe(1);
    expect(left('src/api/pending.json')).toBe(1);
    expect(left('nothing-like-it')).toBe(0);
  });
});

describe('every combination of categories, with and without a search (SC-001)', () => {
  const kinds = FILTER_CATEGORIES;
  const subsets = kinds.reduce<FilterCategory[][]>(
    (all, kind) => [...all, ...all.map((subset) => [...subset, kind])],
    [[]],
  );
  /** A plain restatement of the rules, written out for each dependency. */
  const expected = (on: FilterCategory[], search: string): string[] =>
    graph()
      .dependencies.filter((dependency) => {
        const classified = dependency.category !== 'other';
        const inCategory = classified
          ? on.length === 0 || on.includes(dependency.category as FilterCategory)
          : on.length === 0;
        const text = index().get(dependency.id) ?? '';
        return inCategory && (search === '' || text.includes(search));
      })
      .map(({ id }) => id)
      .sort();

  it.each(subsets.flatMap((on) => ['', 'alpha', 'db'].map((text) => [on, text] as const)))(
    'shows what the rules say for %j and the search %j',
    (on, text) => {
      expect(find(text, { categories: on })).toEqual(expected([...on], text));
    },
  );
});

describe('the unclassified option (FR-002, FR-005)', () => {
  const OTHER = [DEP.terms, DEP.loose].sort();

  it('leaves out the unclassified and shows the rest', () => {
    const result = shownSet(graph(), { excludeUnclassified: true }, index());

    expect(result.dependencies.size).toBe(7);
    OTHER.forEach((id) => {
      expect(result.dependencies.has(id)).toBe(false);
    });
  });

  it('counts what it hides only while no category is on', () => {
    expect(shownSet(graph(), { excludeUnclassified: true }, index()).hiddenUnclassified).toBe(2);
    expect(
      shownSet(graph(), { excludeUnclassified: true, categories: ['cache'] }, index())
        .hiddenUnclassified,
    ).toBe(0);
  });

  it('counts only those the search would have found', () => {
    const result = shownSet(graph(), { excludeUnclassified: true, search: 'terms' }, index());

    expect(result.hiddenUnclassified).toBe(1);
  });

  it('says so in the indication', () => {
    const filters = { excludeUnclassified: true };

    expect(indication(filters, shownSet(graph(), filters, index()))).toBe(
      'Showing 7 of 9 dependencies. Unclassified: left out (2 hidden). 1 application hidden.',
    );
  });

  it('is shown whatever the option while a category is on, which already leaves them out', () => {
    expect(
      ids(
        shownSet(graph(), { categories: ['cache'], excludeUnclassified: false }, index())
          .dependencies,
      ),
    ).toEqual([DEP.cache]);
  });

  it('keeps entries not yet organised unless the option leaves them out', () => {
    const left = (filters: FilterState) =>
      filterOrganised(organised(), filters, shownSet(graph(), filters, index()), index())
        .notYetOrganised.length;

    expect(left({})).toBe(1);
    expect(left({ excludeUnclassified: true })).toBe(0);
    expect(left({ categories: ['cache'] })).toBe(0);
  });
});

describe('every combination of categories, the option and a search (SC-001)', () => {
  const subsets = FILTER_CATEGORIES.reduce<FilterCategory[][]>(
    (all, kind) => [...all, ...all.map((subset) => [...subset, kind])],
    [[]],
  );
  const expected = (on: FilterCategory[], exclude: boolean, search: string): string[] =>
    graph()
      .dependencies.filter((dependency) => {
        const shownByKind =
          dependency.category === 'other'
            ? on.length === 0 && !exclude
            : on.length === 0 || on.includes(dependency.category);
        return (
          shownByKind && (search === '' || (index().get(dependency.id) ?? '').includes(search))
        );
      })
      .map(({ id }) => id)
      .sort();

  it.each(
    subsets.flatMap((on) =>
      [false, true].flatMap((exclude) =>
        ['', 'example'].map((text) => [on, exclude, text] as const),
      ),
    ),
  )('shows what the rules say for %j, left out %j, search %j', (on, exclude, text) => {
    expect(find(text, { categories: on, excludeUnclassified: exclude })).toEqual(
      expected([...on], exclude, text),
    );
  });
});
