import type {
  Attribution,
  Diagnostic,
  ExternalDependency,
  SourceFinding,
  Unassigned,
} from '@outboundlens/contracts';
import { configurationReferenceText, sourceReferenceText } from '../results/evidence-text.ts';
import {
  organise,
  type DependencyItem,
  type Evidence,
  type Organised,
  type Results,
} from '../results/organise.ts';

/**
 * What the inspector shows for one dependency (F6 data model), derived from a scan's results
 * without changing them. Everything is text the analyzer has already masked.
 */
export interface EvidenceItem {
  findingId: string;
  workspaceFolder: number;
  origin: Evidence['origin'];
  /** Only when there is more than one workspace folder. */
  folderName?: string;
  filePath: string;
  line?: number;
  column?: number;
  status: Evidence['finding']['status'];
  local: boolean;
  gitIgnored: boolean;
  /** The library it reaches the application through, if it does. */
  through?: string;
  /** Code only: the setting name that is the only reason it is listed here. */
  matchedSetting?: string;
  /** What it refers to, in words. Never a value. */
  refersTo: string[];
  /** Configuration only. */
  keyPath?: string;
  /** Configuration only, when it differs from the dependency's address. */
  value?: string;
  environment?: string;
  /** Code only. Absent means not known; nothing is guessed. */
  className?: string;
  methodName?: string;
  api?: string;
  declaredAt?: NonNullable<SourceFinding['declaredAt']>;
}

/** How an application comes to have a dependency, most direct first. */
const LINKS = ['own', 'included', 'library', 'setting-name'] as const;

export type Link = (typeof LINKS)[number];

export interface Owner {
  applicationId: string;
  name: string;
  /** The project path, when another application has the same name. */
  detail?: string;
  /** The most direct way any of its evidence reaches it. */
  link: Link;
  libraries: string[];
  settings: string[];
  /** In order of folder, path, line and column. */
  evidence: EvidenceItem[];
}

/** Evidence that no application can be shown to have, for one reason. */
export interface UnownedGroup {
  status: Unassigned['status'];
  reason: Unassigned['reason'];
  project?: string;
  evidence: EvidenceItem[];
}

export interface Inspection {
  id: string;
  name: string;
  category: ExternalDependency['category'];
  product?: ExternalDependency['product'];
  status: ExternalDependency['status'];
  /** The masked value. */
  address?: string;
  /** For an unresolved dependency, what it refers to. */
  refersTo: string[];
  owners: Owner[];
  unowned: UnownedGroup[];
  /** Each finding once, however many applications it is listed under. */
  evidenceCount: number;
  /** The scan left something out, so there may be more than is listed. */
  incomplete: boolean;
}

export type InspectedResults = Results & { folderNames: string[]; diagnostics: Diagnostic[] };

/** The limits that can drop evidence. Evidence over the attribution limit is still listed. */
const DROPPING = new Set(['scan.result_limit_reached', 'scan.file_too_large']);

function itemOf(evidence: Evidence, address: string, folderNames: string[]): EvidenceItem {
  const { finding } = evidence;
  const { filePath, line, column } = finding.location;
  const folderName = folderNames.length > 1 ? folderNames[finding.workspaceFolder] : undefined;
  const common = {
    findingId: finding.id,
    workspaceFolder: finding.workspaceFolder,
    origin: evidence.origin,
    ...(folderName !== undefined && { folderName }),
    filePath,
    ...(line !== undefined && { line }),
    ...(column !== undefined && { column }),
    status: finding.status,
    local: finding.isLocal,
    gitIgnored: finding.isGitIgnored,
  };
  if (evidence.origin === 'configuration') {
    const { configKeyPath, maskedValue, environmentVariant, references } = evidence.finding;
    return {
      ...common,
      refersTo: (references ?? []).map(configurationReferenceText),
      keyPath: configKeyPath,
      ...(maskedValue !== '' && maskedValue !== address && { value: maskedValue }),
      ...(environmentVariant !== undefined && { environment: environmentVariant }),
    };
  }
  const { reference, containingType, containingMember, api, declaredAt } = evidence.finding;
  return {
    ...common,
    refersTo: reference ? [sourceReferenceText(reference)] : [],
    ...(containingType !== undefined && { className: containingType }),
    ...(containingMember !== undefined && { methodName: containingMember }),
    api,
    ...(declaredAt && { declaredAt }),
  };
}

const linkOf = (record: Attribution): Link =>
  record.matchedBySettingName === true ? 'setting-name' : record.via;

/** Ordinal, so the order does not depend on the user's locale. */
const unique = (values: (string | undefined)[]): string[] =>
  [...new Set(values.filter((value) => value !== undefined))].sort();

/** Says of each piece of evidence what it goes through to reach one application. */
function linked(
  evidence: Evidence[],
  items: EvidenceItem[],
  records: Attribution[],
): Pick<Owner, 'link' | 'libraries' | 'settings' | 'evidence'> {
  const marked = items.map((item, index) => {
    const behind = records.filter((record) => record.findingIds.includes(item.findingId));
    const through = unique(behind.map((record) => record.library))[0];
    const from = evidence[index];
    // A name is the reason only when nothing else puts the code here.
    const setting =
      from?.origin === 'source' && behind.every((record) => linkOf(record) === 'setting-name')
        ? from.finding.reference?.name
        : undefined;
    return {
      ...item,
      ...(through !== undefined && { through }),
      ...(setting !== undefined && { matchedSetting: setting }),
    };
  });
  const links = new Set(records.map(linkOf));
  return {
    link: LINKS.find((link) => links.has(link)) ?? 'own',
    libraries: unique(records.map((record) => record.library)),
    settings: unique(marked.map((item) => item.matchedSetting)),
    evidence: marked,
  };
}

/** One group for each status, reason and project, in the order the results give them. */
function unownedGroups(
  records: Unassigned[],
  status: Unassigned['status'],
  items: EvidenceItem[],
): UnownedGroup[] {
  const groups = new Map<string, { record: Unassigned; ids: Set<string> }>();
  for (const record of records) {
    if (record.status !== status) continue;
    const key = `${record.reason}\0${record.project ?? ''}`;
    const group = groups.get(key) ?? { record, ids: new Set<string>() };
    for (const id of record.findingIds) group.ids.add(id);
    groups.set(key, group);
  }
  return [...groups.values()].map(({ record: { reason, project }, ids }) => ({
    status,
    reason,
    ...(project !== undefined && { project }),
    evidence: items.filter((item) => ids.has(item.findingId)),
  }));
}

/**
 * The item whose first finding gives a dependency's name and the one address the inspector shows:
 * the first application that has it, else Shared, else Unattributed. The search uses the same, so
 * that what can be found is what can be seen.
 */
export function shownFirst(organised: Organised, dependencyId: string): DependencyItem | undefined {
  const among = (items: DependencyItem[]): DependencyItem | undefined =>
    items.find((item) => item.key === dependencyId);
  for (const { dependencies } of organised.applications) {
    const item = among(dependencies);
    if (item) return item;
  }
  return among(organised.shared) ?? among(organised.unattributed);
}

export function inspect(results: InspectedResults, dependencyId: string): Inspection | undefined {
  const dependency = results.dependencies.find((d) => d.id === dependencyId);
  if (!dependency) return undefined;
  const organised = organise(results);
  const among = (items: DependencyItem[]): DependencyItem | undefined =>
    items.find((item) => item.key === dependencyId);

  const owned = organised.applications.flatMap(({ application, dependencies }) => {
    const item = among(dependencies);
    return item ? [{ application, item }] : [];
  });
  const loose = (['shared', 'unattributed'] as const).flatMap((status) => {
    const item = among(organised[status]);
    return item ? [{ status, item }] : [];
  });
  const first = shownFirst(organised, dependencyId)?.first;
  if (!first) return undefined;

  const { label, maskedValue } = first.finding;
  const listed = (item: DependencyItem): EvidenceItem[] =>
    item.evidence.map((evidence) => itemOf(evidence, maskedValue, results.folderNames));
  const names = results.applications.map((application) => application.name);
  const owners = owned.map(({ application: { id, name, projectPath }, item }) => ({
    applicationId: id,
    name,
    ...(names.indexOf(name) !== names.lastIndexOf(name) && { detail: projectPath }),
    ...linked(
      item.evidence,
      listed(item),
      results.attributions.filter(
        (record) => record.applicationId === id && record.dependencyId === dependencyId,
      ),
    ),
  }));
  const records = results.unassigned.filter((record) => record.dependencyId === dependencyId);
  const unowned = loose.flatMap(({ status, item }) => unownedGroups(records, status, listed(item)));
  const all = [...owners, ...unowned].flatMap((group) => group.evidence);

  return {
    id: dependencyId,
    name: label,
    category: dependency.category,
    ...(dependency.product && { product: dependency.product }),
    status: dependency.status,
    ...(maskedValue !== '' && { address: maskedValue }),
    refersTo:
      dependency.status === 'unresolved' ? [...new Set(all.flatMap((e) => e.refersTo))] : [],
    owners,
    unowned,
    evidenceCount: new Set(all.map((e) => e.findingId)).size,
    incomplete: results.diagnostics.some(({ code }) => DROPPING.has(code)),
  };
}
