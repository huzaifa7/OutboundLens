import type { GraphViewPayload, GraphViewport } from '@outboundlens/contracts';
import type { Position } from './arrange.ts';

/**
 * What the graph remembers between visits (F5 data model, GraphViewState): identifiers and numbers
 * only. The extension holds it in memory; the Webview never stores it.
 */
export type ViewState = GraphViewPayload;

export const INITIAL_VIEW: ViewState = { view: 'graph', moved: [] };

const MOVED_LIMIT = 5000;
const FURTHEST = 1_000_000;

const within = (value: number): number => Math.min(FURTHEST, Math.max(-FURTHEST, value));

export function select(state: ViewState, id: string | undefined): ViewState {
  const next = { ...state };
  // How far the inspector was scrolled belongs to what was selected.
  if (id !== state.selectedId) delete next.inspectorScroll;
  if (id === undefined) delete next.selectedId;
  else next.selectedId = id;
  return next;
}

/** Remembers how far the inspector of a dependency is scrolled, while it is still selected. */
export function scrolledTo(state: ViewState, id: string, scroll: number): ViewState {
  const inspectorScroll = Math.min(FURTHEST, Math.max(0, Math.round(scroll)));
  if (state.selectedId !== id || state.inspectorScroll === inspectorScroll) return state;
  return { ...state, inspectorScroll };
}

/** Without a viewport, the whole graph is fitted to view. */
export function fitted(state: ViewState): ViewState {
  const next = { ...state };
  delete next.viewport;
  return next;
}

export function lookingAt(state: ViewState, { x, y, zoom }: GraphViewport): ViewState {
  return { ...state, viewport: { x: within(x), y: within(y), zoom } };
}

export function moveNode(state: ViewState, id: string, { x, y }: Position): ViewState {
  const others = state.moved.filter((node) => node.id !== id);
  return {
    ...state,
    moved: [...others, { id, x: within(x), y: within(y) }].slice(-MOVED_LIMIT),
  };
}

/** Drops what names a node that is not there; the same object when nothing does. */
export function pruned(state: ViewState, ids: ReadonlySet<string>): ViewState {
  const moved = state.moved.filter((node) => ids.has(node.id));
  const gone = state.selectedId !== undefined && !ids.has(state.selectedId);
  if (!gone && moved.length === state.moved.length) return state;
  return { ...select(state, gone ? undefined : state.selectedId), moved };
}
