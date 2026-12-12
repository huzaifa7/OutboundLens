import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PROTOCOL_VERSION, type OpenSourcePayload } from '@outboundlens/contracts';
import type { Bridge } from './bridge.ts';
import { organise } from './results/organise.ts';
import { describeGraph } from './graph/describe.ts';
import { FilterBar } from './graph/FilterBar.tsx';
import { buildSearchIndex, shownSet, type FilterState } from './graph/filters.ts';
import type { GraphFocus } from './graph/GraphCanvas.tsx';
import { GraphView } from './graph/GraphView.tsx';
import { inspect } from './graph/inspect.ts';
import { holdInspectorFocus } from './graph/inspector-focus.ts';
import { panelState } from './graph/panel-state.ts';
import {
  INITIAL_VIEW,
  pruned,
  resetFilters,
  select,
  withFilters,
  type ViewState,
} from './graph/view-state.ts';
import { ResultsList } from './results/ResultsList.tsx';
import {
  ageText,
  announcement,
  earlierText,
  OUT_OF_DATE_TEXT,
  NOT_SCANNED,
  progressText,
  withResults,
} from './results/scan-state.ts';

type Status =
  | { kind: 'idle' }
  | { kind: 'checking'; requestId: string }
  | { kind: 'ok'; analyzerVersion: string }
  | { kind: 'error'; message: string };

function statusText(status: Status): string {
  switch (status.kind) {
    case 'idle':
      return 'Analyzer not checked yet.';
    case 'checking':
      return 'Checking analyzer…';
    case 'ok':
      return `Analyzer connected (placeholder) v${status.analyzerVersion}`;
    case 'error':
      return status.message;
  }
}

/** How long the search text must rest before it is saved. */
const SAVE_PAUSE_MS = 300;

/**
 * The OutboundLens panel: an analyzer check and a workspace scan with its results, as a graph or a
 * list. All text is rendered as React text nodes (no raw HTML), styling uses VS Code theme variables only, and status
 * changes are announced politely.
 */
export function App({ bridge }: { bridge: Bridge }) {
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const [scan, setScan] = useState(NOT_SCANNED);
  const [graphView, setGraphView] = useState(INITIAL_VIEW);
  const currentView = useRef(INITIAL_VIEW);
  const graphFocus = useRef<GraphFocus>({ inside: false, restore: false });
  const [leftOn, setLeftOn] = useState<string>();
  const listEntry = useRef<string>(undefined);
  const listButton = useRef<HTMLButtonElement>(null);
  const scanButton = useRef<HTMLButtonElement>(null);
  const viewSwitch = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<() => void>(undefined);

  /** Shows a change to the view, and has the extension remember it. */
  const [cleared, setCleared] = useState(false);
  // What the panel says aloud about a large graph being drawn. The region is always on the page, so a
  // change to its text is announced; the text is not removed the moment the drawing ends (H-010).
  const [drawing, setDrawing] = useState<'idle' | 'drawing' | 'drawn'>('idle');
  const onDrawing = useCallback((now: boolean) => {
    setDrawing((before) => (now ? 'drawing' : before === 'drawing' ? 'drawn' : before));
  }, []);
  useEffect(() => {
    if (drawing !== 'drawn') return;
    const timer = setTimeout(() => {
      setDrawing('idle');
    }, 6000);
    return () => {
      clearTimeout(timer);
    };
  }, [drawing]);
  const focusGraphAfter = useRef(false);
  const pendingSave = useRef<ReturnType<typeof setTimeout>>(undefined);
  const changeView = useCallback(
    (
      change: (state: ViewState) => ViewState,
      saveAfterPause = false,
      clearedSelection = false,
    ): void => {
      const next = change(currentView.current);
      if (next === currentView.current) return;
      currentView.current = next;
      setGraphView(next);
      // The note about a cleared selection lasts until the filters or the selection next change.
      setCleared(clearedSelection);
      clearTimeout(pendingSave.current);
      const save = (): void => {
        pendingSave.current = undefined;
        bridge.send({
          protocolVersion: PROTOCOL_VERSION,
          type: 'webview/saveGraphView',
          payload: currentView.current,
        });
      };
      // Typed text is saved once the typing pauses; everything else, and whatever was waiting,
      // at once (research R5).
      if (saveAfterPause) pendingSave.current = setTimeout(save, SAVE_PAUSE_MS);
      else save();
    },
    [bridge],
  );
  useEffect(
    () => () => {
      clearTimeout(pendingSave.current);
    },
    [],
  );

  useEffect(() => {
    const unsubscribe = bridge.subscribe((message) => {
      if (message.type === 'host/ping') {
        bridge.send({
          protocolVersion: PROTOCOL_VERSION,
          type: 'webview/pong',
          requestId: message.requestId,
          payload: { nonce: message.payload.nonce },
        });
        return;
      }
      if (message.type === 'host/scanStatus') {
        const { payload } = message;
        setScan((view) => ({ ...view, status: payload }));
        if (payload.state === 'no_workspace') {
          currentView.current = INITIAL_VIEW;
          setGraphView(INITIAL_VIEW);
        }
        return;
      }
      if (message.type === 'host/scanResults') {
        const { payload } = message;
        returnFocus.current ??= holdInspectorFocus();
        setScan((view) => withResults(view, payload));
        return;
      }
      if (message.type === 'host/graphView') {
        currentView.current = message.payload;
        setGraphView(message.payload);
        return;
      }
      const { payload } = message;
      setStatus(
        payload.state === 'ok'
          ? { kind: 'ok', analyzerVersion: payload.health.analyzerVersion }
          : { kind: 'error', message: payload.diagnostic.message },
      );
    });
    bridge.send({ protocolVersion: PROTOCOL_VERSION, type: 'webview/ready', payload: {} });
    return unsubscribe;
  }, [bridge]);

  const checking = status.kind === 'checking';

  const checkAnalyzer = (): void => {
    if (checking) return;
    const requestId = crypto.randomUUID();
    setStatus({ kind: 'checking', requestId });
    bridge.send({
      protocolVersion: PROTOCOL_VERSION,
      type: 'webview/requestAnalyzerHealth',
      requestId,
      payload: {},
    });
  };

  const scanning = scan.status.state === 'running';
  const startScan = (): void => {
    if (scanning) return;
    bridge.send({ protocolVersion: PROTOCOL_VERSION, type: 'webview/requestScan', payload: {} });
  };
  const cancelScan = (): void => {
    bridge.send({ protocolVersion: PROTOCOL_VERSION, type: 'webview/cancelScan', payload: {} });
    // The Cancel button disappears when the scan ends, which would drop focus out of the panel.
    scanButton.current?.focus();
  };
  const openSource = (payload: OpenSourcePayload): void => {
    bridge.send({ protocolVersion: PROTOCOL_VERSION, type: 'webview/openSource', payload });
  };
  const progress = progressText(scan);

  const { applications, dependencies, attributions, unassigned, findings, sourceFindings } = scan;
  const { diagnostics, folderNames } = scan;
  const graph = useMemo(
    () =>
      describeGraph({
        applications,
        dependencies,
        attributions,
        unassigned,
        findings,
        sourceFindings,
      }),
    [applications, dependencies, attributions, unassigned, findings, sourceFindings],
  );
  const filters: FilterState = useMemo(() => graphView.filters ?? {}, [graphView.filters]);
  const organised = useMemo(
    () =>
      organise({
        applications,
        dependencies,
        attributions,
        unassigned,
        findings,
        sourceFindings,
      }),
    [applications, dependencies, attributions, unassigned, findings, sourceFindings],
  );
  const searchIndex = useMemo(() => buildSearchIndex(organised), [organised]);
  const shown = useMemo(() => shownSet(graph, filters, searchIndex), [graph, filters, searchIndex]);
  /** Whether a node is one the filters show. A node that is not in the results is not hidden. */
  const hiddenBy = (kept: typeof shown, id: string | undefined): boolean =>
    id !== undefined &&
    [...graph.applications, ...graph.dependencies].some((node) => node.id === id) &&
    !kept.applications.has(id) &&
    !kept.dependencies.has(id);
  /** Clears the selection a filter hides, saying so, and keeps the keyboard in the panel. */
  const clearHidden = (): void => {
    focusGraphAfter.current = document.activeElement?.closest('.graph-inspector') != null;
    changeView((state) => select(state, undefined), false, true);
  };
  const filter = (next: FilterState): void => {
    const onlyText =
      JSON.stringify({ ...next, search: '' }) === JSON.stringify({ ...filters, search: '' });
    const hides = hiddenBy(shownSet(graph, next, searchIndex), currentView.current.selectedId);
    if (hides)
      focusGraphAfter.current = document.activeElement?.closest('.graph-inspector') != null;
    changeView(
      (state) => {
        const changed = withFilters(state, next);
        return hides ? select(changed, undefined) : changed;
      },
      onlyText && !hides,
      hides,
    );
  };
  const reset = (): void => {
    changeView(resetFilters);
  };
  /** The reset in the empty message goes away when used, so focus moves to the search. */
  const resetFromMessage = (): void => {
    reset();
    document.querySelector<HTMLElement>('.filter-search')?.focus();
  };
  const { selectedId } = graphView;
  const inspection = useMemo(
    () =>
      selectedId === undefined
        ? undefined
        : inspect(
            {
              applications,
              dependencies,
              attributions,
              unassigned,
              findings,
              sourceFindings,
              diagnostics,
              folderNames,
            },
            selectedId,
          ),
    [
      selectedId,
      applications,
      dependencies,
      attributions,
      unassigned,
      findings,
      sourceFindings,
      diagnostics,
      folderNames,
    ],
  );
  useLayoutEffect(() => {
    returnFocus.current?.();
    returnFocus.current = undefined;
  }, [scan]);
  const finished = scan.status.state === 'complete' || scan.status.state === 'partial';
  const ungrouped = organised.notYetOrganised.length > 0;
  const panel = panelState(scan.status, {
    applications: graph.applications.length,
    dependencies: graph.dependencies.length,
    ungrouped,
  });

  // New results can leave the selected node hidden by the filters as well.
  const selectionHidden = hiddenBy(shown, graphView.selectedId);
  useEffect(() => {
    if (selectionHidden) clearHidden();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the selection becomes hidden
  }, [selectionHidden]);
  useLayoutEffect(() => {
    if (!focusGraphAfter.current || graphView.selectedId !== undefined) return;
    focusGraphAfter.current = false;
    document.querySelector<HTMLElement>('.graph-canvas')?.focus({ preventScroll: true });
  }, [graphView.selectedId]);

  // A finished scan forgets what was remembered about nodes it no longer has.
  useEffect(() => {
    const ids = new Set([...graph.applications, ...graph.dependencies].map((node) => node.id));
    if (finished && ids.size > 0) changeView((state) => pruned(state, ids));
  }, [graph, finished, changeView]);

  // The graph sits below the title and the scan controls, so when a scan's graph arrives the page
  // scrolls to it. Nothing else moves the page: not selecting, and not switching views.
  const arrived = finished && panel.graph;
  useEffect(() => {
    if (arrived && currentView.current.view === 'graph') {
      viewSwitch.current?.scrollIntoView({ block: 'start' });
    }
  }, [arrived]);

  const view = graphView.view;
  const showView = (next: ViewState['view']): void => {
    if (next === view) return;
    graphFocus.current.restore = next === 'graph';
    setLeftOn(graphFocus.current.id);
    changeView((state) => ({ ...state, view: next }));
  };
  const showInList = (id: string): void => {
    listEntry.current = id;
    showView('list');
  };

  // Going to something in the list opens whatever holds it and puts focus there, so that focus is
  // not lost with the button that was pressed.
  useEffect(() => {
    const id = listEntry.current;
    if (view !== 'list' || id === undefined) return;
    listEntry.current = undefined;
    const entry = document.querySelector<HTMLElement>(`[data-node-id="${id}"]`);
    for (let d = entry?.closest('details'); d; d = d.parentElement?.closest('details')) {
      d.open = true;
    }
    (entry ?? listButton.current)?.focus();
  }, [view]);

  const panelActions = {
    // The buttons in the message go away once pressed, so focus moves to one that stays.
    scan: (): void => {
      startScan();
      scanButton.current?.focus();
    },
    cancel: cancelScan,
    seeList: (): void => {
      showInList('ungrouped');
    },
    seeProblems: (): void => {
      showInList('problems');
    },
  };

  return (
    <main className="app">
      <h1>OutboundLens</h1>
      <p className="subtitle">
        Finds the external dependencies in your configuration and source code. Nothing leaves this
        machine.
      </p>
      {/* aria-disabled, not disabled: a disabled button would drop keyboard focus out of the panel. */}
      <button type="button" onClick={checkAnalyzer} aria-disabled={checking}>
        Check analyzer
      </button>
      <div role="status" aria-live="polite" className={`status status-${status.kind}`}>
        {statusText(status)}
      </div>
      <div className="scan-actions">
        <button ref={scanButton} type="button" onClick={startScan} aria-disabled={scanning}>
          Scan workspace
        </button>
        {scanning && (
          <button type="button" onClick={cancelScan}>
            Cancel
          </button>
        )}
      </div>
      <p aria-live="polite" aria-atomic="true" data-testid="scan-announcement" className="status">
        {announcement(scan)}
      </p>
      <p
        aria-live="polite"
        aria-atomic="true"
        data-testid="drawing-announcement"
        className="visually-hidden"
      >
        {drawing === 'drawing'
          ? 'Drawing the graph. This can take a few seconds.'
          : drawing === 'drawn'
            ? 'Graph drawn.'
            : ''}
      </p>
      {progress !== undefined && <p className="subtitle">{progress}</p>}
      {ageText(scan) !== undefined && <p className="subtitle scan-age">{ageText(scan)}</p>}
      {earlierText(scan) !== undefined && <p className="subtitle scan-age">{earlierText(scan)}</p>}
      {scan.status.outOfDate && <p className="notice scan-age">{OUT_OF_DATE_TEXT}</p>}
      <div ref={viewSwitch} role="group" aria-label="View" className="view-switch">
        <button
          type="button"
          aria-pressed={view === 'graph'}
          onClick={() => {
            showView('graph');
          }}
        >
          Graph
        </button>
        <button
          ref={listButton}
          type="button"
          aria-pressed={view === 'list'}
          onClick={() => {
            showView('list');
          }}
        >
          List
        </button>
      </div>
      {(graph.applications.length > 0 || graph.dependencies.length > 0) && (
        <FilterBar
          filters={filters}
          shown={shown}
          note={cleared ? 'Selection cleared because of the filter.' : undefined}
          onChange={filter}
          onReset={reset}
        />
      )}
      {view === 'graph' ? (
        <GraphView
          graph={graph}
          shown={shown}
          onReset={resetFromMessage}
          inspection={inspection}
          panel={panel}
          status={scan.status}
          actions={panelActions}
          state={graphView}
          onChange={changeView}
          onShowInList={showInList}
          onOpen={openSource}
          focusRef={graphFocus}
          initialFocus={leftOn}
          onDrawing={onDrawing}
        />
      ) : (
        <ResultsList
          finished={finished}
          results={scan}
          reviewProjects={scan.reviewProjects}
          diagnostics={scan.diagnostics}
          folderNames={scan.folderNames}
          onOpenSource={openSource}
          filters={filters}
          shown={shown}
          searchIndex={searchIndex}
          onReset={resetFromMessage}
        />
      )}
    </main>
  );
}
