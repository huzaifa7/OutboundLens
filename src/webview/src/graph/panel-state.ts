import type { ScanStatusPayload } from '@outboundlens/contracts';

/**
 * What the graph view says about the scan, and whether it draws a graph (F5 data model, "Panel
 * states").
 */
export interface Found {
  applications: number;
  dependencies: number;
  /** There are results that have not been grouped into dependencies, so cannot be drawn. */
  ungrouped: boolean;
}

export interface Panel {
  message?:
    | 'not_scanned'
    | 'no_folder'
    | 'scanning'
    | 'unsupported'
    | 'ungrouped'
    | 'nothing_found'
    | 'failed'
    | 'cancelled';
  graph: boolean;
  incomplete?: boolean;
  note?: 'no_applications' | 'no_dependencies';
  seeList?: boolean;
}

export function panelState({ state, summary }: ScanStatusPayload, found: Found): Panel {
  const graph = found.applications + found.dependencies > 0;
  switch (state) {
    case 'idle':
      return graph ? { graph } : { message: 'not_scanned', graph };
    case 'no_workspace':
      return { message: 'no_folder', graph: false };
    case 'running':
      return graph ? { graph } : { message: 'scanning', graph };
    case 'failed':
      return { message: 'failed', graph };
    case 'cancelled':
      return { message: 'cancelled', graph, ...(!graph && found.ungrouped && { seeList: true }) };
    case 'complete':
    case 'partial': {
      const incomplete = state === 'partial' && { incomplete: true };
      if (graph) {
        return {
          graph,
          ...incomplete,
          ...(found.applications === 0 && { note: 'no_applications' as const }),
          ...(found.dependencies === 0 && { note: 'no_dependencies' as const }),
        };
      }
      // Only a scan that read everything can say there was nothing of a supported kind to read.
      if (
        state === 'complete' &&
        summary?.configFilesFound === 0 &&
        summary.sourceFilesFound === 0 &&
        summary.projectFilesFound === 0
      ) {
        return { message: 'unsupported', graph };
      }
      if (found.ungrouped) return { message: 'ungrouped', graph, seeList: true, ...incomplete };
      return { message: 'nothing_found', graph, ...incomplete };
    }
  }
}
