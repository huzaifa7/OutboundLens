import { ReactFlowProvider } from '@xyflow/react';
import { useState, type RefObject } from 'react';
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
}) {
  const [legend, setLegend] = useState(true);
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
        <GraphCanvas
          graph={graph}
          shown={shown}
          state={state}
          onChange={onChange}
          focusRef={focusRef}
          initialFocus={initialFocus}
        />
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
