import { UNASSIGNED_REASON_TEXT } from '../results/reasons.ts';
import { CATEGORY_TEXT, PRODUCT_TEXT, STATUS_TEXT } from '../results/text.ts';
import type { ApplicationNode, DependencyNode } from './describe.ts';

const dependencyCount = (count: number): string =>
  count === 0 ? 'No dependencies' : count === 1 ? '1 dependency' : `${String(count)} dependencies`;

/** What is selected. It says what the node is, not where it was found; that is in the list. */
export function SelectionBar({
  node,
  joined,
  onShowInList,
  onClear,
}: {
  node: ApplicationNode | DependencyNode;
  /** How many lines the node has, so the reader knows when they have found them all. */
  joined: number;
  onShowInList: () => void;
  onClear: () => void;
}) {
  return (
    <section className="graph-selection" aria-label="Selection">
      <strong>{node.name}</strong>
      {'category' in node ? (
        <>
          <span>
            {CATEGORY_TEXT[node.category]}
            {node.product && ` · ${PRODUCT_TEXT[node.product]}`}
          </span>
          <span>{STATUS_TEXT[node.status]}</span>
          {node.unowned && <span>{node.unowned === 'shared' ? 'Shared' : 'Unattributed'}</span>}
          {node.reasons.map(({ reason, project }) => (
            <span key={`${reason}:${project ?? ''}`}>
              {UNASSIGNED_REASON_TEXT[reason]}
              {project !== undefined && ` Project: ${project}`}
            </span>
          ))}
        </>
      ) : (
        <>
          <span>{node.kinds}</span>
          <span>{dependencyCount(joined)}</span>
        </>
      )}
      <button type="button" onClick={onShowInList}>
        Show in list
      </button>
      <button type="button" onClick={onClear}>
        Clear selection
      </button>
    </section>
  );
}
