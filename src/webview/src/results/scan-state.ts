import type {
  ConfigurationFinding,
  Diagnostic,
  ScanResultsPayload,
  ScanStatusPayload,
} from '@outboundlens/contracts';

/** What the Webview shows about scanning. Held in memory only, never in `setState` (FR-016). */
export interface ScanView {
  status: ScanStatusPayload;
  findings: ConfigurationFinding[];
  diagnostics: Diagnostic[];
  folderNames: string[];
}

export const NOT_SCANNED: ScanView = {
  status: { state: 'idle' },
  findings: [],
  diagnostics: [],
  folderNames: [],
};

export function withResults(view: ScanView, payload: ScanResultsPayload): ScanView {
  return {
    status: view.status,
    findings: payload.reset ? payload.findings : view.findings.concat(payload.findings),
    diagnostics: payload.reset ? payload.diagnostics : view.diagnostics.concat(payload.diagnostics),
    folderNames: payload.folderNames,
  };
}

const plural = (count: number, one: string, many: string): string =>
  `${String(count)} ${count === 1 ? one : many}`;

function counts(findings: ConfigurationFinding[]): string {
  const unresolved = findings.filter((f) => f.status === 'unresolved').length;
  return `${plural(findings.length - unresolved, 'dependency', 'dependencies')}, ${String(unresolved)} unresolved`;
}

/** The sentence announced when the scan state changes. */
export function announcement({ status, findings }: ScanView): string {
  switch (status.state) {
    case 'idle':
      return 'Not scanned yet.';
    case 'running':
      return 'Scanning…';
    case 'complete':
      return status.summary?.configFilesFound === 0
        ? 'Scan complete: no configuration files found.'
        : `Scan complete: ${counts(findings)}.`;
    case 'partial':
      return `Scan finished with problems, so results may be incomplete: ${counts(findings)}.`;
    case 'cancelled':
      return `Scan cancelled: ${counts(findings)} found before it stopped.`;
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
