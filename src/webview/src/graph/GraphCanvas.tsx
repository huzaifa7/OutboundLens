import { Position, ReactFlow, useReactFlow, type Edge, type OnNodesChange } from '@xyflow/react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import { MAX_ZOOM, MIN_ZOOM, useGraphActions, type ChangeView } from './actions.ts';
import { arrange, NODE_HEIGHT, NODE_WIDTH, type Position as Place } from './arrange.ts';
import { lineId, type GraphDescription } from './describe.ts';
import { visibleGraph, type Shown } from './filters.ts';
import { neighbour, type Direction } from './navigate.ts';
import { openingView } from './opening.ts';
import { NODE_TYPES, type GraphFlowNode } from './Nodes.tsx';
import { spokenDescriptions } from './spoken.ts';
import { lookingAt, moveNode, select, type ViewState } from './view-state.ts';
import './graph.css';

/** Which node has, or last had, the keyboard. Kept by the panel so it outlives the graph. */
export interface GraphFocus {
  id?: string | undefined;
  /** The focus is in the graph now. */
  inside: boolean;
  /** Give the node focus when the graph is next shown. */
  restore: boolean;
}

/** How far Shift and Ctrl with an arrow key go. */
const NUDGE = 20;
const PAN = 80;

const ARROWS: Partial<Record<string, [Direction, x: number, y: number]>> = {
  ArrowUp: ['up', 0, -1],
  ArrowDown: ['down', 0, 1],
  ArrowLeft: ['left', -1, 0],
  ArrowRight: ['right', 1, 0],
};

/** Where lines meet a node. Saying so up front means nothing has to be measured to draw them. */
const handle = (type: 'source' | 'target') => ({
  type,
  position: type === 'source' ? Position.Right : Position.Left,
  x: type === 'source' ? NODE_WIDTH : 0,
  y: NODE_HEIGHT / 2,
  width: 1,
  height: 1,
});
const APPLICATION_HANDLES = [handle('source')];
const DEPENDENCY_HANDLES = [handle('target')];

interface Size {
  width: number;
  height: number;
}

const nodeIdOf = (target: EventTarget): string | undefined =>
  (target as Element).closest('.react-flow__node')?.getAttribute('data-id') ?? undefined;

/** The drawing itself. Lines show what was found, so they cannot be made, chosen or removed. */
export function GraphCanvas({
  graph: whole,
  shown,
  state,
  onChange,
  focusRef,
  initialFocus,
}: {
  /** The whole graph, which is arranged whatever the filters leave out. */
  graph: GraphDescription;
  /** What the filters leave shown. Only these nodes and the lines between them are drawn. */
  shown: Shown;
  state: ViewState;
  onChange: ChangeView;
  focusRef: RefObject<GraphFocus>;
  /** The node that had the keyboard when the graph was last left. */
  initialFocus: string | undefined;
}) {
  const flow = useReactFlow();
  const actions = useGraphActions(onChange);
  const canvas = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(initialFocus);
  const [dragged, setDragged] = useState<{ id: string; position: Place }>();
  // Only what the graph was first shown with; after that the user moves it.
  const [first] = useState(state.viewport);
  // The opening view depends on how much room there is, so the room is measured before drawing.
  const [room, setRoom] = useState<{ width: number; height: number }>();
  const measure = useCallback((box: HTMLDivElement | null) => {
    canvas.current = box;
    if (box) setRoom((known) => known ?? { width: box.offsetWidth, height: box.offsetHeight });
  }, []);

  // The whole graph is arranged, so that what is shown stays where it was (FR-009).
  const everyPlace = useMemo(
    () => arrange(whole, new Map(state.moved.map(({ id, x, y }) => [id, { x, y }]))),
    [whole, state.moved],
  );
  const graph = useMemo(() => visibleGraph(whole, shown), [whole, shown]);
  const positions = useMemo(() => {
    const ids = new Set([...graph.applications, ...graph.dependencies].map(({ id }) => id));
    return new Map([...everyPlace].filter(([id]) => ids.has(id)));
  }, [everyPlace, graph]);
  const spoken = useMemo(() => spokenDescriptions(graph), [graph]);
  const selected =
    state.selectedId !== undefined && positions.has(state.selectedId)
      ? state.selectedId
      : undefined;
  /** The selected node and everything joined to it. */
  const near = useMemo(() => {
    if (selected === undefined) return undefined;
    const ids = new Set([selected]);
    for (const { applicationId, dependencyId } of graph.lines) {
      if (applicationId === selected) ids.add(dependencyId);
      if (dependencyId === selected) ids.add(applicationId);
    }
    return ids;
  }, [graph, selected]);
  /** The one node that Tab reaches. */
  const tabStop =
    current !== undefined && positions.has(current)
      ? current
      : (selected ?? [...positions.keys()][0]);

  const nodes = useMemo(() => {
    const placed = (id: string) => ({
      id,
      position: dragged?.id === id ? dragged.position : (positions.get(id) ?? { x: 0, y: 0 }),
      width: NODE_WIDTH,
      height: NODE_HEIGHT,
      // Every node is this size. Without being told, React Flow forgets it whenever a node object
      // is replaced, and then will not fit the view.
      measured: { width: NODE_WIDTH, height: NODE_HEIGHT },
      selected: id === selected,
      className: near && !near.has(id) ? 'graph-faded' : '',
    });
    const said = (id: string) => ({ spoken: spoken.get(id) ?? '', tabStop: id === tabStop });
    return [
      ...graph.applications.map((node): GraphFlowNode => ({
        ...placed(node.id),
        type: 'application',
        handles: APPLICATION_HANDLES,
        data: { node, ...said(node.id) },
      })),
      ...graph.dependencies.map((node): GraphFlowNode => ({
        ...placed(node.id),
        type: 'dependency',
        handles: DEPENDENCY_HANDLES,
        data: { node, ...said(node.id) },
      })),
    ];
  }, [graph, positions, dragged, selected, near, spoken, tabStop]);

  const edges = useMemo(
    () =>
      graph.lines.map((line): Edge => {
        const joined = line.applicationId === selected || line.dependencyId === selected;
        const highlight =
          selected === undefined ? '' : joined ? 'graph-line-selected' : 'graph-faded';
        return {
          id: lineId(line),
          source: line.applicationId,
          target: line.dependencyId,
          className: `${line.indirect ? 'graph-line-indirect' : 'graph-line-direct'} ${highlight}`,
          selectable: false,
          deletable: false,
          focusable: false,
        };
      }),
    [graph, selected],
  );

  const element = useCallback(
    (id: string): HTMLElement | null | undefined =>
      canvas.current?.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"] .graph-node`),
    [],
  );

  /** Pans, if need be, so that the whole of a node is on screen. */
  const reveal = (id: string): void => {
    const box = canvas.current?.getBoundingClientRect();
    const position = positions.get(id);
    if (!box?.width || !position) return;
    const { x, y, zoom } = flow.getViewport();
    const off = (start: number, size: number, room: number): number =>
      start < 0 ? start - NUDGE : start + size > room ? start + size - room + NUDGE : 0;
    const dx = off(position.x * zoom + x, NODE_WIDTH * zoom, box.width);
    const dy = off(position.y * zoom + y, NODE_HEIGHT * zoom, box.height);
    if (dx !== 0 || dy !== 0) actions.pan(dx, dy);
  };

  /**
   * The inspector takes room from the graph. If that would hide the selected node, the graph moves
   * by the least that shows it. It is not the user's own move, so it is not remembered.
   */
  const keepSelectedInView = (before: Size, after: Size): void => {
    const position = selected === undefined ? undefined : positions.get(selected);
    if (!position) return;
    const { x, y, zoom } = flow.getViewport();
    const left = position.x * zoom + x;
    const top = position.y * zoom + y;
    const width = NODE_WIDTH * zoom;
    const height = NODE_HEIGHT * zoom;
    const inside = (start: number, size: number, room: number): boolean =>
      start >= 0 && start + size <= room;
    if (!inside(left, width, before.width) || !inside(top, height, before.height)) return;
    // Never so far that the start of the node leaves the other side.
    const over = (start: number, size: number, room: number): number =>
      start + size > room ? Math.min(start, start + size - room + NUDGE) : 0;
    const dx = over(left, width, after.width);
    const dy = over(top, height, after.height);
    if (dx !== 0 || dy !== 0) void flow.setViewport({ x: x - dx, y: y - dy, zoom });
  };
  const keepRef = useRef(keepSelectedInView);
  useEffect(() => {
    keepRef.current = keepSelectedInView;
  });
  useEffect(() => {
    const box = canvas.current;
    if (!box) return;
    let before: Size = { width: box.offsetWidth, height: box.offsetHeight };
    const observer = new ResizeObserver(() => {
      const after = { width: box.offsetWidth, height: box.offsetHeight };
      if (after.width < before.width || after.height < before.height) {
        keepRef.current(before, after);
      }
      before = after;
    });
    observer.observe(box);
    return () => {
      observer.disconnect();
    };
  }, []);

  const choose = (id: string | undefined): void => {
    if (id !== state.selectedId) onChange((now) => select(now, id));
  };

  /** Shows the graph as it opens: as much of it as can be seen with names readable. */
  const open = (): void => {
    const box = canvas.current;
    if (box)
      void flow.setViewport(openingView(positions.values(), box.offsetWidth, box.offsetHeight));
  };
  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  });

  // A new scan can take away the node that has focus; the graph takes it over.
  useEffect(() => {
    const { id, inside } = focusRef.current;
    if (inside && id !== undefined && !positions.has(id)) {
      canvas.current?.focus({ preventScroll: true });
    }
  }, [positions, focusRef]);

  // Coming back from the list puts focus where it was.
  useEffect(() => {
    const { id, restore } = focusRef.current;
    if (!restore || id === undefined) return;
    const timer = setTimeout(() => {
      focusRef.current.restore = false;
      element(id)?.focus({ preventScroll: true });
    });
    return () => {
      clearTimeout(timer);
    };
  }, [element, focusRef]);

  // Until the user has moved the view, it is shown afresh as nodes come and go.
  const everyId = [...everyPlace.keys()].join();
  const shownIds = useRef(everyId);
  useEffect(() => {
    if (shownIds.current === everyId) return;
    shownIds.current = everyId;
    if (!state.viewport) openRef.current();
  }, [everyId, state.viewport]);

  const onKeyDown = (event: KeyboardEvent): void => {
    const id = nodeIdOf(event.target);
    const arrow = ARROWS[event.key];
    if (arrow) {
      const [direction, x, y] = arrow;
      if (event.ctrlKey || event.metaKey) {
        actions.pan(x * PAN, y * PAN);
      } else if (event.shiftKey) {
        const from = id === undefined ? undefined : positions.get(id);
        if (id !== undefined && from) {
          onChange((now) => moveNode(now, id, { x: from.x + x * NUDGE, y: from.y + y * NUDGE }));
        }
      } else if (id !== undefined) {
        const next = neighbour(positions, id, direction);
        if (next !== undefined) {
          element(next)?.focus({ preventScroll: true });
          reveal(next);
        }
      }
    } else if ((event.key === 'Enter' || event.key === ' ') && id !== undefined) {
      choose(id);
    } else if (event.key === 'Escape') {
      choose(undefined);
    } else if (event.key === '+' || event.key === '=') {
      actions.zoomIn();
    } else if (event.key === '-') {
      actions.zoomOut();
    } else if (event.key === '0') {
      actions.fit();
    } else {
      return;
    }
    event.preventDefault();
  };

  const onNodesChange: OnNodesChange<GraphFlowNode> = (changes) => {
    for (const change of changes) {
      if (change.type === 'position' && change.dragging && change.position) {
        setDragged({ id: change.id, position: change.position });
      }
    }
  };

  return (
    <div
      ref={measure}
      className="graph-canvas"
      role="group"
      aria-label="Dependency graph"
      tabIndex={-1}
      onKeyDown={onKeyDown}
      onFocus={(event) => {
        const id = nodeIdOf(event.target);
        focusRef.current.inside = true;
        if (id === undefined) return;
        focusRef.current.id = id;
        setCurrent(id);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) focusRef.current.inside = false;
      }}
    >
      {room && (
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={NODE_TYPES}
          // The library marks this element as an application; it needs a name of its own (finding H-003).
          aria-label="Graph canvas"
          defaultViewport={first ?? openingView(positions.values(), room.width, room.height)}
          minZoom={MIN_ZOOM}
          maxZoom={MAX_ZOOM}
          nodesConnectable={false}
          nodesFocusable={false}
          edgesFocusable={false}
          edgesReconnectable={false}
          disableKeyboardA11y
          deleteKeyCode={null}
          selectionKeyCode={null}
          multiSelectionKeyCode={null}
          panActivationKeyCode={null}
          zoomActivationKeyCode={null}
          zoomOnDoubleClick={false}
          selectNodesOnDrag={false}
          nodeDragThreshold={4}
          onNodesChange={onNodesChange}
          onNodeDragStop={(_, node) => {
            setDragged(undefined);
            onChange((now) => moveNode(now, node.id, node.position));
          }}
          onNodeClick={(_, node) => {
            setCurrent(node.id);
            focusRef.current.id = node.id;
            choose(node.id);
          }}
          onPaneClick={() => {
            choose(undefined);
          }}
          onMoveEnd={(event, viewport) => {
            // Only moves the user made; fitting says there is nothing to remember.
            if (event) onChange((now) => lookingAt(now, viewport));
          }}
        />
      )}
    </div>
  );
}
