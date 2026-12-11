import type { GraphViewPayload } from '@outboundlens/contracts';

const INITIAL: GraphViewPayload = { view: 'graph', moved: [] };

/**
 * What the graph view was left like: which view, the selection, moved nodes and zoom (F5 research
 * R7). Held in memory only, so it is forgotten when the editor closes, and never logged.
 */
export class GraphViewStore {
  private state = INITIAL;

  get(): GraphViewPayload {
    return this.state;
  }

  set(state: GraphViewPayload): void {
    this.state = state;
  }

  clear(): void {
    this.state = INITIAL;
  }
}
