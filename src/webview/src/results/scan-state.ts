import type {
  Application,
  Attribution,
  ConfigurationFinding,
  Diagnostic,
  ExternalDependency,
  ReviewProject,
  ScanResultsPayload,
  ScanStatusPayload,
  SourceFinding,
  Unassigned,
} from '@outboundlens/contracts';
import { organise } from './organise.ts';

/** What the Webview shows about scanning. Held in memory only, never in `setState` (FR-016). */
export interface ScanView {
  status: ScanStatusPayload;
  findings: ConfigurationFinding[];
  sourceFindings: SourceFinding[];
  applications: Application[];
  reviewProjects: ReviewProject[];
  dependencies: ExternalDependency[];
  attributions: Attribution[];
  unassigned: Unassigned[];
  diagnostics: Diagnostic[];
  folderNames: string[];
}

export const NOT_SCANNED: ScanView = {
  status: { state: 'idle' },
  findings: [],
  sourceFindings: [],
  applications: [],
  reviewProjects: [],
  dependencies: [],
  attributions: [],
  unassigned: [],
  diagnostics: [],
  folderNames: [],
};

export function withResults(view: ScanView, payload: ScanResultsPayload): ScanView {
  const held = <T>(before: T[], added: T[]): T[] => (payload.reset ? added : before.concat(added));
  return {
    status: view.status,
    findings: held(view.findings, payload.findings),
    sourceFindings: held(view.sourceFindings, payload.sourceFindings),
    applications: held(view.applications, payload.applications),
    reviewProjects: held(view.reviewProjects, payload.reviewProjects),
    dependencies: held(view.dependencies, payload.dependencies),
    attributions: held(view.attributions, payload.attributions),
    unassigned: held(view.unassigned, payload.unassigned),
    diagnostics: held(view.diagnostics, payload.diagnostics),
    folderNames: payload.folderNames,
  };
}

const plural = (count: number, one: string, many: string): string =>
  `${String(count)} ${count === 1 ? one : many}`;

/** What was found, and how much of it no application has. */
function counts(view: ScanView): string {
  const { shared, unattributed, notYetOrganised } = organise(view);
  const without = new Set([...shared, ...unattributed].map((item) => item.key)).size;
  const parts = [
    plural(view.applications.length, 'application', 'applications'),
    plural(view.dependencies.length, 'dependency', 'dependencies'),
    `${String(without)} shared or unattributed`,
  ];
  if (notYetOrganised.length > 0) {
    parts.push(`${plural(notYetOrganised.length, 'result', 'results')} not yet organised`);
  }
  return parts.join(', ');
}

/** Said when a newer scan did not finish, so what is shown is older than the status. */
export const EARLIER_RESULTS_TEXT = 'Showing the results of an earlier scan.';

/** Said while the results may be out of date; the notice is not a button, Scan workspace is the refresh. */
export const OUT_OF_DATE_TEXT =
  'The workspace has changed since this scan, so these results may be out of date. Scan the workspace to refresh.';

/** A time in the developer's own locale: the time alone if it is today, the date too if not. */
function formatTime(iso: string, now = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const today = date.toDateString() === now.toDateString();
  return today
    ? date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
    : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

/** When the results shown are from, when they are the latest scan's. */
export function ageText({ status }: ScanView): string | undefined {
  if (status.resultsAt === undefined || status.showingEarlierResults) return undefined;
  return `Results from a scan at ${formatTime(status.resultsAt)}.`;
}

/** Said when a newer scan did not finish, so what is shown is older than the status. */
export function earlierText({ status }: ScanView): string | undefined {
  if (!status.showingEarlierResults) return undefined;
  return status.resultsAt === undefined
    ? EARLIER_RESULTS_TEXT
    : `Showing the results of an earlier scan, from ${formatTime(status.resultsAt)}.`;
}

/** The sentence announced when the scan state changes, with the notice when it applies. */
export function announcement(view: ScanView): string {
  const said = stateAnnouncement(view);
  return view.status.outOfDate ? `${said} ${OUT_OF_DATE_TEXT}` : said;
}

function stateAnnouncement(view: ScanView): string {
  const { status } = view;
  const earlier = earlierText(view) ?? EARLIER_RESULTS_TEXT;
  switch (status.state) {
    case 'idle':
      return 'Not scanned yet.';
    case 'running':
      return 'Scanning…';
    case 'complete':
      return status.summary?.configFilesFound === 0 && !status.summary.sourceFilesFound
        ? 'Scan complete: no configuration or source files found.'
        : `Scan complete: ${counts(view)}.`;
    case 'partial':
      return `Scan finished with problems, so results may be incomplete: ${counts(view)}.`;
    case 'cancelled':
      return status.showingEarlierResults
        ? `Scan cancelled. ${earlier}`
        : `Scan cancelled: ${counts(view)} found before it stopped.`;
    case 'failed':
      return ['Scan failed.', status.diagnostic?.message, status.showingEarlierResults && earlier]
        .filter(Boolean)
        .join(' ');
    case 'no_workspace':
      return 'Open a folder to scan it.';
  }
}

export function progressText({ status }: ScanView): string | undefined {
  if (status.state !== 'running' || !status.progress) return undefined;
  const { filesAnalysed, findingsSoFar } = status.progress;
  return `${plural(filesAnalysed, 'file', 'files')} analysed, ${plural(findingsSoFar, 'result', 'results')} so far`;
}
