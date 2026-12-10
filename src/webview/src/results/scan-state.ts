import type {
  ConfigurationFinding,
  Diagnostic,
  ScanResultsPayload,
  ScanStatusPayload,
  SourceFinding,
} from '@outboundlens/contracts';
import { groupSources } from './group-source.ts';

/** What the Webview shows about scanning. Held in memory only, never in `setState` (FR-016). */
export interface ScanView {
  status: ScanStatusPayload;
  findings: ConfigurationFinding[];
  sourceFindings: SourceFinding[];
  diagnostics: Diagnostic[];
  folderNames: string[];
}

export const NOT_SCANNED: ScanView = {
  status: { state: 'idle' },
  findings: [],
  sourceFindings: [],
  diagnostics: [],
  folderNames: [],
};

export function withResults(view: ScanView, payload: ScanResultsPayload): ScanView {
  return {
    status: view.status,
    findings: payload.reset ? payload.findings : view.findings.concat(payload.findings),
    sourceFindings: payload.reset
      ? payload.sourceFindings
      : view.sourceFindings.concat(payload.sourceFindings),
    diagnostics: payload.reset ? payload.diagnostics : view.diagnostics.concat(payload.diagnostics),
    folderNames: payload.folderNames,
  };
}

const plural = (count: number, one: string, many: string): string =>
  `${String(count)} ${count === 1 ? one : many}`;

/** Configuration results by status, then the source references if there are any. */
function counts({ findings, sourceFindings }: ScanView): string {
  const unresolved = findings.filter((f) => f.status === 'unresolved').length;
  const configuration = `${plural(findings.length - unresolved, 'dependency', 'dependencies')}, ${String(unresolved)} unresolved`;
  const references = groupSources(sourceFindings).length;
  return references === 0
    ? configuration
    : `${configuration}, ${plural(references, 'source reference', 'source references')}`;
}

/** The sentence announced when the scan state changes. */
export function announcement(view: ScanView): string {
  const { status } = view;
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
      return `Scan cancelled: ${counts(view)} found before it stopped.`;
    case 'failed':
      return `Scan failed. ${status.diagnostic?.message ?? ''}`.trim();
    case 'no_workspace':
      return 'Open a folder to scan it.';
  }
}

export function progressText({ status }: ScanView): string | undefined {
  if (status.state !== 'running' || !status.progress) return undefined;
  const { filesAnalysed, findingsSoFar } = status.progress;
  return `${plural(filesAnalysed, 'file', 'files')} analysed, ${plural(findingsSoFar, 'result', 'results')} so far`;
}
