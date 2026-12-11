import type { ScanStatusPayload } from '@outboundlens/contracts';
import type { Panel } from './panel-state.ts';

const TEXT: Record<Exclude<NonNullable<Panel['message']>, 'failed'>, string> = {
  not_scanned: 'This workspace has not been scanned yet.',
  no_folder: 'Open a folder to scan it.',
  scanning: 'Scanning the workspace…',
  unsupported:
    'This does not look like a supported repository. OutboundLens reads C# projects, C# source ' +
    'code, and .NET and Azure Functions settings files.',
  ungrouped: 'A graph cannot be drawn from these results yet.',
  nothing_found:
    'No applications or external dependencies were found in the C# projects, source code and ' +
    'configuration files.',
  cancelled: 'The scan was cancelled.',
};

const NOTE_TEXT: Record<NonNullable<Panel['note']>, string> = {
  no_applications: 'No applications were found, so no lines can be drawn.',
  no_dependencies: 'No external dependencies were found.',
};

export interface PanelActions {
  scan: () => void;
  cancel: () => void;
  seeList: () => void;
  seeProblems: () => void;
}

/** Says why there is no graph, or why it may not be the whole picture, and what to do next. */
export function PanelMessage({
  panel,
  status,
  actions,
}: {
  panel: Panel;
  status: ScanStatusPayload;
  actions: PanelActions;
}) {
  const { message, incomplete, note, seeList } = panel;
  if (!message && !incomplete && !note) return null;
  const button = (label: string, act: () => void) => (
    <button type="button" onClick={act}>
      {label}
    </button>
  );
  return (
    <div className="graph-state" data-testid="graph-state">
      {message && (
        <p>
          {message === 'failed'
            ? (status.diagnostic?.message ?? 'The scan failed.')
            : TEXT[message]}
        </p>
      )}
      {note && <p>{NOTE_TEXT[note]}</p>}
      {incomplete && <p>The scan had problems, so the results may be incomplete.</p>}
      {message === 'not_scanned' && button('Scan workspace', actions.scan)}
      {message === 'scanning' && button('Cancel', actions.cancel)}
      {message === 'failed' && button('Try again', actions.scan)}
      {message === 'cancelled' && button('Scan again', actions.scan)}
      {seeList && button('See the list', actions.seeList)}
      {incomplete && button('See problems', actions.seeProblems)}
    </div>
  );
}
