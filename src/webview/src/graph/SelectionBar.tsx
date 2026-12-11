import type { ApplicationNode } from './describe.ts';

const dependencyCount = (count: number): string =>
  count === 0 ? 'No dependencies' : count === 1 ? '1 dependency' : `${String(count)} dependencies`;

/** Which application is selected. A selected dependency has the inspector instead. */
export function SelectionBar({
  application,
  dependencies,
  onShowInList,
  onClear,
}: {
  application: ApplicationNode;
  /** How many it has, so the reader knows when they have found them all. */
  dependencies: number;
  onShowInList: () => void;
  onClear: () => void;
}) {
  return (
    <section className="graph-selection" aria-label="Selection">
      <strong>{application.name}</strong>
      <span>{application.kinds}</span>
      <span>{dependencyCount(dependencies)}</span>
      <button type="button" onClick={onShowInList}>
        Show in list
      </button>
      <button type="button" onClick={onClear}>
        Clear selection
      </button>
    </section>
  );
}
