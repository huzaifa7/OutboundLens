import type {
  Application,
  ConfigurationFinding,
  Diagnostic,
  ExternalDependency,
  ReviewProject,
  ScanResultsPayload,
  SourceFinding,
} from '@outboundlens/contracts';
import { HOSTILE_CORPUS, type HostileString } from './hostile-corpus.ts';

/**
 * Results of identical shape in two forms: every free-text field set from one corpus entry, and a
 * benign twin whose strings are plain words of the same length. A test compares what is drawn.
 */

export type Form = 'hostile' | 'benign';

/** Fits a string to a schema limit, keeping at least one character. */
function fit(value: string, max: number): string {
  const clipped = value.length > max ? value.slice(0, max) : value;
  return clipped.length === 0 ? 'x' : clipped;
}

/** A path the schema accepts: relative, no backslash, no NUL, no `..` segment. */
function asPath(value: string, max: number): string {
  const cleaned = value
    .replace(/[\\\u0000]/g, '_')
    .replace(/^[/]+/, '')
    .replace(/^([A-Za-z]):/, '$1_');
  const noDots = cleaned.replace(/(^|\/)\.\.(\/|$)/g, '$1__$2');
  return fit(`src/${noDots}`, max);
}

function same(length: number): string {
  return 'a'.repeat(Math.max(1, length));
}

const id = (n: number): string => n.toString(16).padStart(32, '0');

/** The text of one entry in the chosen form. */
function text(entry: HostileString, form: Form, max: number): string {
  const hostile = fit(entry.value, max);
  return form === 'hostile' ? hostile : same(hostile.length);
}

function pathText(entry: HostileString, form: Form, max: number): string {
  const hostile = asPath(entry.value, max);
  return form === 'hostile' ? hostile : same(hostile.length);
}

/** Results built from one corpus entry. */
export function resultsFrom(entry: HostileString, form: Form): ScanResultsPayload {
  const application: Application = {
    id: id(1),
    name: text(entry, form, 200),
    kind: 'web',
    workspaceFolder: 0,
    projectPath: pathText(entry, form, 1024),
    rule: 'app.web_sdk',
  };
  const review: ReviewProject = {
    id: id(2),
    name: text(entry, form, 200),
    workspaceFolder: 0,
    projectPath: pathText(entry, form, 1024),
    reason: 'unknown_project_type',
  };
  const setting: ConfigurationFinding = {
    id: id(10),
    status: 'confirmed',
    kind: 'connection_string',
    label: text(entry, form, 200),
    maskedValue: text(entry, form, 1024),
    location: { filePath: pathText(entry, form, 1024), line: 1, column: 1 },
    workspaceFolder: 0,
    configKeyPath: text(entry, form, 512),
    environmentVariant: text(entry, form, 200),
    isLocal: false,
    isGitIgnored: false,
    references: [{ type: 'placeholder', name: text(entry, form, 64) }],
  };
  const sourceFinding: SourceFinding = {
    id: id(11),
    status: 'confirmed',
    category: 'http-api',
    literalType: 'web_address',
    label: text(entry, form, 200),
    maskedValue: text(entry, form, 1024),
    patternId: 'http.baseAddress',
    api: text(entry, form, 200),
    location: { filePath: pathText(entry, form, 1024), line: 3, column: 5 },
    workspaceFolder: 0,
    containingType: text(entry, form, 512),
    containingMember: text(entry, form, 512),
    isLocal: false,
    isGitIgnored: false,
    reference: { type: 'configuration_key', name: text(entry, form, 64) },
  };
  const dependency: ExternalDependency = { id: id(20), category: 'http-api', status: 'confirmed' };
  const lonely: ExternalDependency = { id: id(21), category: 'database', status: 'inferred' };
  const diagnostic: Diagnostic = {
    code: 'analyzer.hostile_text',
    severity: 'warning',
    message: text(entry, form, 500),
    source: 'analyzer',
    location: { filePath: pathText(entry, form, 1024), line: 1 },
  };
  return {
    reset: true,
    applications: [application],
    reviewProjects: [review],
    dependencies: [dependency, lonely],
    attributions: [
      {
        applicationId: application.id,
        dependencyId: dependency.id,
        via: 'library',
        library: text(entry, form, 200),
        findingIds: [setting.id, sourceFinding.id],
      },
    ],
    unassigned: [
      {
        dependencyId: lonely.id,
        status: 'unattributed',
        reason: 'no_owning_project',
        project: text(entry, form, 200),
        findingIds: [sourceFinding.id],
      },
    ],
    findings: [setting],
    sourceFindings: [sourceFinding],
    diagnostics: [diagnostic],
    folderNames: [fit(text(entry, form, 255), 255)],
  };
}

/** One results payload per corpus entry, in the chosen form. */
export function allResults(form: Form): { name: string; results: ScanResultsPayload }[] {
  return HOSTILE_CORPUS.map((entry) => ({ name: entry.name, results: resultsFrom(entry, form) }));
}
