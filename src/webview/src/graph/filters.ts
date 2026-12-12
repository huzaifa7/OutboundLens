import type { GraphFilters } from '@outboundlens/contracts';
import { CATEGORY_TEXT } from '../results/text.ts';
import type { DependencyItem, Organised } from '../results/organise.ts';
import { shownFirst } from './inspect.ts';
import { CATEGORY_ORDER, type Category, type GraphDescription } from './describe.ts';

/**
 * What the developer has asked to see, and which of the graph's nodes that leaves (F7 data model,
 * "Filter state" and "Shown set"). Pure: the same results and the same state give the same answer,
 * for the graph and for the list.
 */
export interface FilterState {
  /** The categories turned on. Empty or absent means all of them. */
  categories?: readonly FilterCategory[];
  /** Other / Unclassified is left out. */
  excludeUnclassified?: boolean;
  /** What is searched for, as typed. */
  search?: string;
}

/** The categories that can be turned on, in the order the legend has them. Not Other. */
export type FilterCategory = Exclude<Category, 'other'>;

/** The state as the message to the host has it, which is the same thing in a stricter type. */
export const asPayload = (filters: FilterState): GraphFilters => filters as GraphFilters;
export const FILTER_CATEGORIES = CATEGORY_ORDER.filter(
  (category): category is FilterCategory => category !== 'other',
);

/** The most characters of search text that count (FR-003). */
export const SEARCH_LIMIT = 500;

/** Lower-case, and `\` and `/` alike, which is how both the text and the paths are compared. */
const normal = (text: string): string => text.toLowerCase().replaceAll('\\', '/');

/** What is looked for: the text cut to the limit, trimmed, as a fragment and not a pattern. */
export const needle = ({ search }: FilterState): string =>
  normal((search ?? '').slice(0, SEARCH_LIMIT).trim());

/** For each dependency, and each entry not yet organised, the one string a search is run on. */
export type SearchIndex = ReadonlyMap<string, string>;

/**
 * The index, from what the list is built from (data-model.md, Search index): the name and the one
 * address the inspector shows, and the path of every piece of evidence in any application or none.
 * Nothing but what the view shows goes in, so a withheld or masked value cannot be found.
 */
export function buildSearchIndex(organised: Organised): SearchIndex {
  const items = [
    ...organised.applications.flatMap(({ dependencies }) => dependencies),
    ...organised.shared,
    ...organised.unattributed,
    ...organised.notYetOrganised,
  ];
  const paths = new Map<string, Set<string>>();
  for (const { key, evidence } of items) {
    const set = paths.get(key) ?? new Set<string>();
    for (const { finding } of evidence) set.add(finding.location.filePath);
    paths.set(key, set);
  }
  const index = new Map<string, string>();
  for (const key of paths.keys()) {
    const { first } = shownFirst(organised, key) ?? items.find((item) => item.key === key) ?? {};
    if (!first) continue;
    const { label, maskedValue } = first.finding;
    index.set(key, normal([label, maskedValue, ...(paths.get(key) ?? [])].join('\n')));
  }
  return index;
}

/** Whether an entry has the search text in it. No search matches everything. */
const matches = (filters: FilterState, index: SearchIndex, id: string): boolean => {
  const text = needle(filters);
  return text === '' || (index.get(id) ?? '').includes(text);
};

/** Nothing asked for: everything is shown. */
export const NO_FILTERS: FilterState = {};

export const categoriesOn = ({ categories }: FilterState): readonly FilterCategory[] =>
  categories ?? [];

/** Whether anything is turned on, left out or searched for. Only spaces is no search. */
export function isActive(filters: FilterState): boolean {
  return (
    categoriesOn(filters).length > 0 ||
    filters.excludeUnclassified === true ||
    needle(filters) !== ''
  );
}

export interface Shown {
  /** The dependencies that satisfy every active part of the state. */
  dependencies: ReadonlySet<string>;
  /** Every application when nothing is active; otherwise those a shown dependency connects to. */
  applications: ReadonlySet<string>;
  /** Every dependency in the results. */
  total: number;
  shown: number;
  hiddenApplications: number;
  /** Unclassified dependencies the option leaves out; counted only while no category is on. */
  hiddenUnclassified: number;
  /** The categories the results hold no dependency of (FR-010). */
  empty: ReadonlySet<Category>;
}

/** Whether a dependency of this category is allowed by the categories and the option. */
function allowed(category: Category, filters: FilterState): boolean {
  const on = categoriesOn(filters);
  if (category === 'other') return on.length === 0 && filters.excludeUnclassified !== true;
  return on.length === 0 || on.includes(category);
}

export function shownSet(
  graph: GraphDescription,
  filters: FilterState,
  index: SearchIndex = new Map(),
): Shown {
  const dependencies = new Set(
    graph.dependencies
      .filter(({ category, id }) => allowed(category, filters) && matches(filters, index, id))
      .map(({ id }) => id),
  );
  const hiddenUnclassified =
    filters.excludeUnclassified === true && categoriesOn(filters).length === 0
      ? graph.dependencies.filter(
          ({ category, id }) => category === 'other' && matches(filters, index, id),
        ).length
      : 0;
  const active = isActive(filters);
  const applications = new Set<string>(
    active
      ? graph.lines
          .filter((line) => dependencies.has(line.dependencyId))
          .map((l) => l.applicationId)
      : graph.applications.map(({ id }) => id),
  );
  const present = new Set(graph.dependencies.map(({ category }) => category));
  return {
    dependencies,
    applications,
    total: graph.dependencies.length,
    shown: dependencies.size,
    hiddenApplications: graph.applications.length - applications.size,
    hiddenUnclassified,
    empty: new Set(CATEGORY_ORDER.filter((category) => !present.has(category))),
  };
}

/** The graph as the filters leave it: the nodes shown, and the lines between shown nodes. */
export function visibleGraph(graph: GraphDescription, shown: Shown): GraphDescription {
  const dependencies = graph.dependencies.filter(({ id }) => shown.dependencies.has(id));
  const present = new Set(dependencies.map(({ category }) => category));
  return {
    applications: graph.applications.filter(({ id }) => shown.applications.has(id)),
    dependencies,
    lines: graph.lines.filter(
      ({ applicationId, dependencyId }) =>
        shown.applications.has(applicationId) && shown.dependencies.has(dependencyId),
    ),
    categories: CATEGORY_ORDER.filter((category) => present.has(category)),
  };
}

const plural = (count: number, one: string, many: string): string =>
  `${String(count)} ${count === 1 ? one : many}`;

/**
 * What the view says is active, and how much is shown (FR-007). The parts that do not apply are
 * left out. The search text is given as typed, to be shown as plain text.
 */
export function indication(filters: FilterState, shown: Shown): string {
  if (!isActive(filters))
    return `Showing all ${plural(shown.total, 'dependency', 'dependencies')}.`;
  const on = categoriesOn(filters);
  const search = (filters.search ?? '').slice(0, SEARCH_LIMIT).trim();
  return [
    `Showing ${String(shown.shown)} of ${plural(shown.total, 'dependency', 'dependencies')}.`,
    on.length > 0 && `Category: ${on.map((category) => CATEGORY_TEXT[category]).join(', ')}.`,
    filters.excludeUnclassified === true &&
      `Unclassified: left out${shown.hiddenUnclassified > 0 ? ` (${String(shown.hiddenUnclassified)} hidden)` : ''}.`,
    search !== '' && `Search: “${search}”.`,
    shown.hiddenApplications > 0 &&
      `${plural(shown.hiddenApplications, 'application', 'applications')} hidden.`,
  ]
    .filter(Boolean)
    .join(' ');
}

/** Entries the analysis has not grouped into a dependency have no category (FR-015, research R10). */
function pendingShown(filters: FilterState): boolean {
  return categoriesOn(filters).length === 0 && filters.excludeUnclassified !== true;
}

/** The list as the filters leave it. The same object when nothing is active. */
export function filterOrganised(
  organised: Organised,
  filters: FilterState,
  shown: Shown,
  index: SearchIndex = new Map(),
): Organised {
  if (!isActive(filters)) return organised;
  const keep = (items: DependencyItem[]): DependencyItem[] =>
    items.filter(({ key }) => shown.dependencies.has(key));
  return {
    applications: organised.applications
      .filter(({ application }) => shown.applications.has(application.id))
      .map(({ application, dependencies }) => ({ application, dependencies: keep(dependencies) })),
    shared: keep(organised.shared),
    unattributed: keep(organised.unattributed),
    notYetOrganised: pendingShown(filters)
      ? organised.notYetOrganised.filter(({ key }) => matches(filters, index, key))
      : [],
  };
}
