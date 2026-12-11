import type { Attribution, ExternalDependency } from '@outboundlens/contracts';
import { organise, type DependencyItem, type Reason, type Results } from '../results/organise.ts';
import { APPLICATION_KIND_TEXT } from '../results/reasons.ts';

/** What the graph shows, derived from a scan's results without changing them (F5 data model). */
export type Category = ExternalDependency['category'];

export interface ApplicationNode {
  id: string;
  name: string;
  /** The kind of application, in words. */
  kinds: string;
  /** The project path, when another application has the same name. */
  detail?: string;
}

export interface DependencyNode {
  id: string;
  name: string;
  category: Category;
  product?: ExternalDependency['product'];
  status: ExternalDependency['status'];
  /** Set only when no application has it. */
  unowned?: 'shared' | 'unattributed';
  /** Why no application has it; empty when one does. */
  reasons: Reason[];
  /** Where its first evidence is, when another dependency looks the same without it. */
  detail?: string;
}

export interface Line {
  applicationId: string;
  dependencyId: string;
  /** All the evidence for it comes through a library or was matched by a setting name. */
  indirect: boolean;
}

export interface GraphDescription {
  applications: ApplicationNode[];
  dependencies: DependencyNode[];
  lines: Line[];
  /** Those present, in the order they are always listed. */
  categories: Category[];
}

export const CATEGORY_ORDER: readonly Category[] = [
  'http-api',
  'database',
  'messaging',
  'cache',
  'storage',
  'other',
];

/** The key of a line, which is also its id in the drawing. */
export const lineId = (line: Pick<Line, 'applicationId' | 'dependencyId'>): string =>
  `${line.applicationId} ${line.dependencyId}`;

/** The values that more than one item has. */
function repeated(values: string[]): Set<string> {
  const seen = new Set<string>();
  return new Set(values.filter((value) => seen.size === seen.add(value).size));
}

const isDirect = (record: Attribution): boolean =>
  record.via !== 'library' && record.matchedBySettingName !== true;

export function describeGraph(results: Results): GraphDescription {
  const organised = organise(results);
  const owned = new Map<string, DependencyItem>(
    organised.applications.flatMap(({ dependencies }) => dependencies.map((d) => [d.key, d])),
  );
  const shared = new Map(organised.shared.map((d) => [d.key, d]));
  const unattributed = new Map(organised.unattributed.map((d) => [d.key, d]));

  const found = results.dependencies.flatMap(({ id, category, product, status }) => {
    const item = owned.get(id) ?? shared.get(id) ?? unattributed.get(id);
    if (!item) return [];
    const unowned = owned.has(id) ? undefined : shared.has(id) ? 'shared' : 'unattributed';
    const node: DependencyNode = {
      id,
      name: item.first.finding.label,
      category,
      ...(product && { product }),
      status,
      ...(unowned && { unowned }),
      reasons: unowned
        ? [...(shared.get(id)?.reasons ?? []), ...(unattributed.get(id)?.reasons ?? [])]
        : [],
    };
    return [{ node, location: item.first.finding.location }];
  });

  const looks = ({ name, category, product }: DependencyNode): string =>
    `${name}\0${category}\0${product ?? ''}`;
  const alike = repeated(found.map(({ node }) => looks(node)));
  const dependencies = found.map(({ node, location }) =>
    alike.has(looks(node))
      ? {
          ...node,
          detail:
            location.line === undefined
              ? location.filePath
              : `${location.filePath}:${String(location.line)}`,
        }
      : node,
  );

  const names = repeated(results.applications.map((a) => a.name));
  const applications = results.applications.map(({ id, name, kind, projectPath }) => ({
    id,
    name,
    kinds: APPLICATION_KIND_TEXT[kind],
    ...(names.has(name) && { detail: projectPath }),
  }));

  const applicationIds = new Set(applications.map((a) => a.id));
  const dependencyIds = new Set(dependencies.map((d) => d.id));
  const lines = new Map<string, Line>();
  for (const record of results.attributions) {
    const { applicationId, dependencyId } = record;
    if (!applicationIds.has(applicationId) || !dependencyIds.has(dependencyId)) continue;
    const before = lines.get(lineId(record));
    lines.set(lineId(record), {
      applicationId,
      dependencyId,
      indirect: (before?.indirect ?? true) && !isDirect(record),
    });
  }

  const present = new Set(dependencies.map((d) => d.category));
  return {
    applications,
    dependencies,
    lines: [...lines.values()],
    categories: CATEGORY_ORDER.filter((category) => present.has(category)),
  };
}
