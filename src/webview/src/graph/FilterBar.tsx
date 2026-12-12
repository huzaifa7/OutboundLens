import { useEffect, useState } from 'react';
import { CATEGORY_TEXT } from '../results/text.ts';
import {
  categoriesOn,
  FILTER_CATEGORIES,
  indication,
  isActive,
  SEARCH_LIMIT,
  type FilterCategory,
  type FilterState,
  type Shown,
} from './filters.ts';

/** How long after the last key the indication is announced (research R7; FR-019 allows 1 s). */
export const ANNOUNCE_MS = 300;

/** The reset's name, here and in the empty message, so that both are found by it. */
export const RESET_TEXT = 'Reset search and filters';

/**
 * The controls above the graph and the list (contracts/filter-controls.md). Everything is React
 * text. The reset uses aria-disabled, not disabled, so that focus is never dropped when it becomes
 * unavailable.
 */
export function FilterBar({
  filters,
  shown,
  note,
  onChange,
  onReset,
}: {
  filters: FilterState;
  shown: Shown;
  /** Said after the indication, such as that the selection was cleared. */
  note?: string | undefined;
  onChange: (next: FilterState) => void;
  onReset: () => void;
}) {
  const on = categoriesOn(filters);
  const toggle = (category: FilterCategory): void => {
    const next = on.includes(category)
      ? on.filter((one) => one !== category)
      : FILTER_CATEGORIES.filter((one) => one === category || on.includes(one));
    onChange({ ...filters, categories: next });
  };
  const active = isActive(filters);

  // Typing is not announced key by key: the line follows once the text has settled. Anything else
  // that changes is announced at once, with the text as typed so far.
  const [settled, setSettled] = useState({ filters, shown });
  const typing =
    (settled.filters.search ?? '') !== (filters.search ?? '') &&
    JSON.stringify([settled.filters.categories, settled.filters.excludeUnclassified]) ===
      JSON.stringify([filters.categories, filters.excludeUnclassified]);
  if (!typing && (settled.filters !== filters || settled.shown !== shown)) {
    setSettled({ filters, shown });
  }
  useEffect(() => {
    if (!typing) return;
    const timer = setTimeout(() => {
      setSettled({ filters, shown });
    }, ANNOUNCE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [typing, filters, shown]);
  const said = typing ? settled : { filters, shown };

  return (
    <div role="search" aria-label="Search and filters" className="filter-bar">
      <input
        type="search"
        className="filter-search"
        aria-label="Search dependencies"
        placeholder="Search by name, address or file"
        maxLength={SEARCH_LIMIT}
        value={filters.search ?? ''}
        onChange={(event) => {
          onChange({ ...filters, search: event.target.value.slice(0, SEARCH_LIMIT) });
        }}
      />
      <fieldset className="filter-categories">
        <legend>Category</legend>
        {FILTER_CATEGORIES.map((category) => (
          <label key={category} className="filter-option">
            <input
              type="checkbox"
              checked={on.includes(category)}
              onChange={() => {
                toggle(category);
              }}
            />
            <span className={`swatch swatch-${category}`} aria-hidden="true" />
            {CATEGORY_TEXT[category]}
            {shown.empty.has(category) && ' (none)'}
          </label>
        ))}
      </fieldset>
      <label className="filter-option">
        <input
          type="checkbox"
          checked={filters.excludeUnclassified !== true}
          onChange={(event) => {
            onChange({ ...filters, excludeUnclassified: !event.target.checked });
          }}
        />
        Include Other / Unclassified{shown.empty.has('other') && ' (none)'}
      </label>
      {on.length > 0 && <span className="filter-note">Not shown while a category is on.</span>}
      <button
        type="button"
        className="filter-reset"
        aria-disabled={!active}
        onClick={() => {
          if (active) onReset();
        }}
      >
        {RESET_TEXT}
      </button>
      <p aria-live="polite" aria-atomic="true" className="filter-indication">
        {[indication(said.filters, said.shown), note].filter(Boolean).join(' ')}
      </p>
    </div>
  );
}
