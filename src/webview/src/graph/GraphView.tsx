import { ReactFlowProvider } from '@xyflow/react';
import { useState, type RefObject } from 'react';
import type { ScanStatusPayload } from '@outboundlens/contracts';
import type { ChangeView } from './actions.ts';
import type { GraphDescription } from './describe.ts';
import { GraphCanvas, type GraphFocus } from './GraphCanvas.tsx';
import { Legend } from './Legend.tsx';
import { PanelMessage, type PanelActions } from './PanelMessage.tsx';
import type { Panel } from './panel-state.ts';
import { SelectionBar } from './SelectionBar.tsx';
import { Toolbar } from './Toolbar.tsx';
import { select, type ViewState } from './view-state.ts';

/**
 * The results of a scan as a graph of applications and the dependencies found for them, or the
 * reason there is none.
 */
export function GraphView({
  graph,
  panel,
  status,
  actions,
  state,
  onChange,
  onShowInList,
  focusRef,
  initialFocus,
}: {
  graph: GraphDescription;
  panel: Panel;
  status: ScanStatusPayload;
  actions: PanelActions;
  state: ViewState;
  onChange: ChangeView;
  onShowInList: (id: string) => void;
  focusRef: RefObject<GraphFocus>;
  initialFocus: string | undefined;
}) {
  const [legend, setLegend] = useState(true);
  const message = <PanelMessage panel={panel} status={status} actions={actions} />;
  if (!panel.graph) return message;
  const selected = [...graph.applications, ...graph.dependencies].find(
    (node) => node.id === state.selectedId,
  );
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
      <GraphCanvas
        graph={graph}
        state={state}
        onChange={onChange}
        focusRef={focusRef}
        initialFocus={initialFocus}
      />
      {/* Below the graph, so that selecting does not move what was clicked. */}
      {selected && (
        <SelectionBar
          node={selected}
          joined={
            graph.lines.filter(
              (line) => line.applicationId === selected.id || line.dependencyId === selected.id,
            ).length
          }
          onShowInList={() => {
            onShowInList(selected.id);
          }}
          onClear={() => {
            onChange((now) => select(now, undefined));
          }}
        />
      )}
      {legend && <Legend categories={graph.categories} />}
      <p className="subtitle">
        A line shows evidence found in your code or configuration. It does not show that the
        application calls the dependency.
      </p>
    </ReactFlowProvider>
  );
}
