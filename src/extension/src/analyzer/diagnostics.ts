import type { Diagnostic } from '@outboundlens/contracts';

/** The F0 analyzer diagnostic codes (data-model.md Diagnostic.code). */
export type AnalyzerDiagnosticCode =
  | 'analyzer.runtime_not_found'
  | 'analyzer.start_failed'
  | 'analyzer.exit_nonzero'
  | 'analyzer.timeout'
  | 'analyzer.malformed_output'
  | 'analyzer.protocol_mismatch';

const INSTALL_HINT =
  'Install the .NET 10 runtime (or later) from https://dotnet.microsoft.com/download, or set the user setting outboundLens.dotnetPath to the absolute path of dotnet.';

/** The listing page's requirements section, written out: the panel renders no links. */
export const REQUIREMENTS_URL =
  'https://github.com/huzaifa7/OutboundLens/blob/main/src/extension/README.md#requirements';

const MESSAGES: Record<AnalyzerDiagnosticCode, string> = {
  'analyzer.runtime_not_found': `No .NET 10 or later runtime was found. ${INSTALL_HINT} Requirements: ${REQUIREMENTS_URL}`,
  'analyzer.start_failed': `The OutboundLens analyzer could not be started. ${INSTALL_HINT}`,
  'analyzer.exit_nonzero':
    'The OutboundLens analyzer stopped without a valid response. See the OutboundLens output channel for details.',
  'analyzer.timeout':
    'The OutboundLens analyzer did not respond within 15 seconds and was stopped. Try again; if it persists, see the OutboundLens output channel.',
  'analyzer.malformed_output':
    'The OutboundLens analyzer sent an invalid response. Reinstall the extension; if it persists, report it with the OutboundLens output channel log.',
  'analyzer.protocol_mismatch':
    'The OutboundLens analyzer speaks an incompatible protocol version. Reinstall the extension so the extension and analyzer match.',
};

/** An actionable diagnostic; `detail` must be non-sensitive (an OS error code, an exit code). */
export function analyzerDiagnostic(code: AnalyzerDiagnosticCode, detail?: string): Diagnostic {
  const message = detail ? `${MESSAGES[code]} (${detail})` : MESSAGES[code];
  return { code, severity: 'error', message: message.slice(0, 500), source: 'extension' };
}
