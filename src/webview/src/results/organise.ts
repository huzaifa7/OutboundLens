import type {
  Application,
  Attribution,
  ConfigurationFinding,
  ExternalDependency,
  SourceFinding,
  Unassigned,
} from '@outboundlens/contracts';

/** The parts of a scan's results that the view arranges. */
export interface Results {
  applications: Application[];
  dependencies: ExternalDependency[];
  attributions: Attribution[];
  unassigned: Unassigned[];
  findings: ConfigurationFinding[];
  sourceFindings: SourceFinding[];
}

export type Evidence = (
  | { origin: 'configuration'; finding: ConfigurationFinding }
  | { origin: 'source'; finding: SourceFinding }
) & {
  /** Code that is here because it reads, by name, a setting that the dependency declares. */
  matched: boolean;
};

export type Reason = Pick<Unassigned, 'reason' | 'project'>;

/** A dependency as one part of the view shows it, with the evidence that puts it there. */
export interface DependencyItem {
  key: string;
  /** The dependency's first finding not matched by name, which gives its label and value. */
  first: Evidence;
  status: ExternalDependency['status'];
  /** What it is. A setting that attribution has not described has none. */
  category?: ExternalDependency['category'];
  product?: ExternalDependency['product'];
  /** In order of folder, path, line and column. */
  evidence: Evidence[];
  /** The libraries the evidence comes through, if any. */
  libraries: string[];
  /** Why no application has it; empty under an application. */
  reasons: Reason[];
}

export interface Organised {
  applications: { application: Application; dependencies: DependencyItem[] }[];
  shared: DependencyItem[];
  unattributed: DependencyItem[];
  /** Findings that attribution has not (or not yet) said anything about. */
  notYetOrganised: DependencyItem[];
}

/** Ordinal, so the order does not depend on the user's locale. */
const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const byPlace = ({ finding: a }: Evidence, { finding: b }: Evidence): number =>
  a.workspaceFolder - b.workspaceFolder ||
  compare(a.location.filePath, b.location.filePath) ||
  (a.location.line ?? 0) - (b.location.line ?? 0) ||
  (a.location.column ?? 0) - (b.location.column ?? 0);

/** What is gathered about one dependency in one part of the view. */
interface Gathered {
  findingIds: Set<string>;
  matched: Set<string>;
  libraries: Set<string>;
  reasons: Map<string, Reason>;
}

type Part = Map<string, Gathered>;

function gather(part: Part, dependencyId: string, findingIds: string[]): Gathered {
  let gathered = part.get(dependencyId);
  if (!gathered) {
    gathered = {
      findingIds: new Set(),
      matched: new Set(),
      libraries: new Set(),
      reasons: new Map(),
    };
    part.set(dependencyId, gathered);
  }
  for (const id of findingIds) gathered.findingIds.add(id);
  return gathered;
}

/** Arranges findings by the application that has them (contracts/webview-application-view.md). */
export function organise(results: Results): Organised {
  const evidence = new Map<string, Evidence>();
  for (const finding of results.findings) {
    evidence.set(finding.id, { origin: 'configuration', finding, matched: false });
  }
  for (const finding of results.sourceFindings) {
    evidence.set(finding.id, { origin: 'source', finding, matched: false });
  }
  /** Where each finding came in the stream. */
  const arrival = new Map([...evidence.keys()].map((id, index) => [id, index]));
  const position = (id: string): number => arrival.get(id) ?? Number.MAX_SAFE_INTEGER;

  const byApplication = new Map<string, Part>(results.applications.map((a) => [a.id, new Map()]));
  const shared: Part = new Map();
  const unattributed: Part = new Map();
  const organised = new Set<string>();
  const firstOf = new Map<string, string>();

  const note = (dependencyId: string, findingIds: string[], matched = false): void => {
    for (const id of findingIds) {
      if (!evidence.has(id)) continue;
      organised.add(id);
      if (matched) continue;
      const first = firstOf.get(dependencyId);
      if (first === undefined || position(id) < position(first)) firstOf.set(dependencyId, id);
    }
  };

  for (const attribution of results.attributions) {
    const { applicationId, dependencyId, findingIds, library } = attribution;
    const matched = attribution.matchedBySettingName === true;
    const part = byApplication.get(applicationId);
    if (!part) continue;
    note(dependencyId, findingIds, matched);
    const gathered = gather(part, dependencyId, findingIds);
    if (matched) for (const id of findingIds) gathered.matched.add(id);
    if (library !== undefined) gathered.libraries.add(library);
  }

  for (const { dependencyId, findingIds, status, reason, project } of results.unassigned) {
    note(dependencyId, findingIds);
    const gathered = gather(status === 'shared' ? shared : unattributed, dependencyId, findingIds);
    gathered.reasons.set(
      `${reason}\0${project ?? ''}`,
      project === undefined ? { reason } : { reason, project },
    );
  }

  const order = new Map(results.dependencies.map((d, index) => [d.id, index]));
  const dependencies = new Map(results.dependencies.map((d) => [d.id, d]));

  const items = (part: Part): DependencyItem[] =>
    [...part]
      .sort(([a], [b]) => (order.get(a) ?? 0) - (order.get(b) ?? 0))
      .flatMap(([dependencyId, gathered]) => {
        const found = [...gathered.findingIds]
          .flatMap((id) => evidence.get(id) ?? [])
          .map((e) => (gathered.matched.has(e.finding.id) ? { ...e, matched: true } : e))
          .sort(byPlace);
        const first = evidence.get(firstOf.get(dependencyId) ?? '');
        const dependency = dependencies.get(dependencyId);
        if (!first || found.length === 0) return [];
        return [
          {
            key: dependencyId,
            first,
            status: dependency?.status ?? first.finding.status,
            ...(dependency && { category: dependency.category }),
            ...(dependency?.product && { product: dependency.product }),
            evidence: found,
            libraries: [...gathered.libraries].sort(compare),
            reasons: [...gathered.reasons.values()],
          },
        ];
      });

  return {
    applications: results.applications.map((application) => ({
      application,
      dependencies: items(byApplication.get(application.id) ?? new Map<string, Gathered>()),
    })),
    shared: items(shared),
    unattributed: items(unattributed),
    notYetOrganised: [...evidence]
      .filter(([id]) => !organised.has(id))
      .map(([id, only]) => ({
        key: id,
        first: only,
        status: only.finding.status,
        ...(only.origin === 'source' && { category: only.finding.category }),
        evidence: [only],
        libraries: [],
        reasons: [],
      })),
  };
}
