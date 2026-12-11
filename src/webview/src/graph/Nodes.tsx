import {
  Handle,
  NodeToolbar,
  Position,
  useViewportStore,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import { useState, type ReactNode } from 'react';
import { CATEGORY_TEXT, PRODUCT_TEXT, STATUS_TEXT } from '../results/text.ts';
import type { ApplicationNode, DependencyNode } from './describe.ts';
import { READABLE_ZOOM } from './opening.ts';

/**
 * The two kinds of node, which differ in shape as well as in words (F5 contracts/graph-view.md).
 * Everything from the repository is rendered as React text nodes.
 */
// A type, not an interface, because React Flow wants node data it can index.
type Reached = {
  /** What a screen reader says for the node. */
  spoken: string;
  /** Tab reaches this node; the arrow keys reach the rest. */
  tabStop: boolean;
};
export type ApplicationFlowNode = Node<{ node: ApplicationNode } & Reached, 'application'>;
export type DependencyFlowNode = Node<{ node: DependencyNode } & Reached, 'dependency'>;
export type GraphFlowNode = ApplicationFlowNode | DependencyFlowNode;

const UNOWNED_TEXT = { shared: 'Shared', unattributed: 'Unattributed' } as const;

/**
 * A node's outline. When it is pointed at, focused or selected, a label that stays the same size at
 * any zoom says what it is (FR-027).
 */
function Shape({
  selected,
  spoken,
  tabStop,
  className,
  label,
  children,
}: Reached & {
  selected: boolean;
  className: string;
  label: string[];
  children: ReactNode;
}) {
  const far = useViewportStore((state) => state.transform[2] < READABLE_ZOOM);
  const [pointed, setPointed] = useState(false);
  const [focused, setFocused] = useState(false);
  return (
    <>
      {(selected || pointed || focused) && (
        <NodeToolbar isVisible position={Position.Top}>
          <div className="graph-label">
            {label.map((line, index) => (
              <div key={index}>{line}</div>
            ))}
          </div>
        </NodeToolbar>
      )}
      <div
        className={`graph-node ${className}${far ? ' graph-node-far' : ''}`}
        role="button"
        tabIndex={tabStop ? 0 : -1}
        aria-label={spoken}
        aria-pressed={selected}
        onMouseEnter={() => {
          setPointed(true);
        }}
        onMouseLeave={() => {
          setPointed(false);
        }}
        onFocus={() => {
          setFocused(true);
        }}
        onBlur={() => {
          setFocused(false);
        }}
      >
        {!far && children}
      </div>
    </>
  );
}

function ApplicationShape({ data, selected }: NodeProps<ApplicationFlowNode>) {
  const { node, ...reached } = data;
  const what = node.detail === undefined ? node.kinds : `${node.kinds} · ${node.detail}`;
  return (
    <>
      <Shape
        {...reached}
        selected={selected}
        className="graph-node-application"
        label={[node.name, what]}
      >
        <span className="graph-node-name">{node.name}</span>
        <span className="graph-node-kind">{what}</span>
      </Shape>
      <Handle type="source" position={Position.Right} isConnectable={false} />
    </>
  );
}

function DependencyShape({ data, selected }: NodeProps<DependencyFlowNode>) {
  const { node, ...reached } = data;
  const what = [
    CATEGORY_TEXT[node.category],
    node.product && PRODUCT_TEXT[node.product],
    node.detail,
  ]
    .filter(Boolean)
    .join(' · ');
  const badges = [
    node.status !== 'confirmed' && STATUS_TEXT[node.status],
    node.unowned && UNOWNED_TEXT[node.unowned],
  ].filter((badge) => typeof badge === 'string');
  return (
    <>
      <Handle type="target" position={Position.Left} isConnectable={false} />
      <Shape
        {...reached}
        selected={selected}
        className={`graph-node-dependency category-${node.category}`}
        label={[node.name, what, ...(badges.length > 0 ? [badges.join(' · ')] : [])]}
      >
        <span className="graph-node-name">{node.name}</span>
        <span className="graph-node-kind">{what}</span>
        {badges.length > 0 && (
          <span className="graph-node-badges">
            {badges.map((badge) => (
              <span key={badge} className="tag">
                {badge}
              </span>
            ))}
          </span>
        )}
      </Shape>
    </>
  );
}

export const NODE_TYPES = { application: ApplicationShape, dependency: DependencyShape };
