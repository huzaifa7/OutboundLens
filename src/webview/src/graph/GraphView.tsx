import { ReactFlowProvider } from '@xyflow/react';
import {
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useState,
  type ComponentProps,
  type RefObject,
} from 'react';
import type { ScanStatusPayload } from '@outboundlens/contracts';
import type { ChangeView } from './actions.ts';
import type { GraphDescription } from './describe.ts';
import { RESET_TEXT } from './FilterBar.tsx';
import { visibleGraph, type Shown } from './filters.ts';
import { GraphCanvas, type GraphFocus } from './GraphCanvas.tsx';
import type { Inspection } from './inspect.ts';
import { evidenceCountText, Inspector, type OpenEvidence } from './Inspector.tsx';
import { Legend } from './Legend.tsx';
import { PanelMessage, type PanelActions } from './PanelMessage.tsx';
import type { Panel } from './panel-state.ts';
import { SelectionBar } from './SelectionBar.tsx';
import { Toolbar } from './Toolbar.tsx';
import { scrolledTo, select, type ViewState } from './view-state.ts';

/**
 * From this many nodes the drawing is done after the panel has said it is working. Below it a
 * change is drawn at once, as it always was.
 */
export const LARGE_GRAPH = 500;

const NOTHING: GraphDescription = { applications: [], dependencies: [], lines: [], categories: [] };

/**
 * The drawing of a large graph. A change is first shown with the old drawing, so that the line
 * saying the graph is being drawn can be painted; React then draws the new one in short pieces
 * that let the page respond in between.
 */
function DeferredCanvas({
  graph,
  shown,
  state,
  onBusy,
  ...rest
}: ComponentProps<typeof GraphCanvas> & { onBusy: (busy: boolean) => void }) {
  const drawnGraph = useDeferredValue(graph, NOTHING);
  const drawnShown = useDeferredValue(shown);
  const drawnState = useDeferredValue(state);
  // Panning only moves the view, which costs nothing, so it is not "drawing".
  const busy =
    drawnGraph !== graph ||
    drawnShown !== shown ||
    drawnState.selectedId !== state.selectedId ||
    drawnState.moved !== state.moved;
  useLayoutEffect(() => {
    onBusy(busy);
  }, [busy, onBusy]);
  useEffect(
    () => () => {
      onBusy(false);
    },
    [onBusy],
  );
  return <GraphCanvas graph={drawnGraph} shown={drawnShown} state={drawnState} {...rest} />;
}

/** Puts the keyboard on a node of the graph. */
function focusNode(id: string): void {
  document
    .querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"] .graph-node`)
    ?.focus({ preventScroll: true });
}

/**
 * The results of a scan as a graph of applications and the dependencies found for them, or the
 * reason there is none.
 */
export function GraphView({
  graph,
  shown,
  onReset,
  inspection,
  panel,
  status,
  actions,
  state,
  onChange,
  onShowInList,
  onOpen,
  focusRef,
  initialFocus,
  onDrawing,
}: {
  graph: GraphDescription;
  /** What the filters leave shown. */
  shown: Shown;
  /** Clears the search and filters, from the message that says nothing matches. */
  onReset: () => void;
  /** What there is to say about the selected node, if it is a dependency. */
  inspection: Inspection | undefined;
  panel: Panel;
  status: ScanStatusPayload;
  actions: PanelActions;
  state: ViewState;
  onChange: ChangeView;
  onShowInList: (id: string) => void;
  onOpen: OpenEvidence;
  focusRef: RefObject<GraphFocus>;
  initialFocus: string | undefined;
  /** Told when a large graph starts and stops being drawn, so the panel can say so aloud. */
  onDrawing: (drawing: boolean) => void;
}) {
  const [legend, setLegend] = useState(true);
  // A large graph takes seconds to draw, and the page cannot show anything while it does. So it is
  // drawn after the panel has said so (finding H-008). A smaller one is drawn at once, as before.
  const large = graph.applications.length + graph.dependencies.length >= LARGE_GRAPH;
  const [busy, setBusy] = useState(false);
  // A line that comes and goes is not announced by a screen reader; the panel's own always-present
  // region is told instead (finding H-010).
  useEffect(() => {
    onDrawing(large && busy);
  }, [large, busy, onDrawing]);
  useEffect(
    () => () => {
      onDrawing(false);
    },
    [onDrawing],
  );
  const message = <PanelMessage panel={panel} status={status} actions={actions} />;
  if (!panel.graph) return message;
  const application = graph.applications.find((node) => node.id === state.selectedId);
  const visible = visibleGraph(graph, shown);
  const nothing = shown.total > 0 && shown.shown === 0;
  const clear = (): void => {
    onChange((now) => select(now, undefined));
  };
  return (
    <ReactFlowProvider>
      {message}
      <Toolbar
        onChange={onChange}
        legend={legend}
        onToggleLegend={() => {
          setLegend(!legend);
        }}
      />
      {/* Always there for a large graph, so that it appearing moves nothing. */}
      {large && (
        <p className="graph-busy">
          {busy ? 'Drawing the graph. This can take a few seconds.' : ''}
        </p>
      )}
      {/* Beside the graph when there is room, below it when there is not. */}
      {nothing && (
        <div role="status" className="graph-state">
          <p>No dependencies match.</p>
          <button type="button" onClick={onReset}>
            {RESET_TEXT}
          </button>
        </div>
      )}
      <div className={inspection ? 'graph-body graph-body-inspecting' : 'graph-body'}>
        {large ? (
          <DeferredCanvas
            graph={graph}
            shown={shown}
            state={state}
            onChange={onChange}
            focusRef={focusRef}
            initialFocus={initialFocus}
            onBusy={setBusy}
          />
        ) : (
          <GraphCanvas
            graph={graph}
            shown={shown}
            state={state}
            onChange={onChange}
            focusRef={focusRef}
            initialFocus={initialFocus}
          />
        )}
        {inspection && (
          <Inspector
            key={inspection.id}
            inspection={inspection}
            scroll={state.inspectorScroll}
            onScrolled={(to) => {
              onChange((now) => scrolledTo(now, inspection.id, to));
            }}
            onClose={() => {
              clear();
              focusNode(inspection.id);
            }}
            onLeaveBackwards={() => {
              focusNode(inspection.id);
            }}
            onShowInList={() => {
              onShowInList(inspection.id);
            }}
            onOpen={onOpen}
          />
        )}
      </div>
      <p aria-live="polite" className="visually-hidden" data-testid="inspector-announcement">
        {inspection && `${inspection.name}, ${evidenceCountText(inspection.evidenceCount)}`}
      </p>
      {/* Below the graph, so that selecting does not move what was clicked. */}
      {application && (
        <SelectionBar
          application={application}
          dependencies={
            visible.lines.filter((line) => line.applicationId === application.id).length
          }
          onShowInList={() => {
            onShowInList(application.id);
          }}
          onClear={clear}
        />
      )}
      {legend && <Legend categories={visible.categories} />}
      <p className="subtitle">
        A line shows evidence found in your code or configuration. It does not show that the
        application calls the dependency.
      </p>
    </ReactFlowProvider>
  );
}
