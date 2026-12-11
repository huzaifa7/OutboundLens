import { CATEGORY_TEXT } from '../results/text.ts';
import type { Category } from './describe.ts';

/** What each mark in the graph means; the categories listed are the ones present. */
const MARKS: [mark: string, text: string][] = [
  ['application', 'Application'],
  ['dependency', 'Dependency'],
  ['line', 'Solid line: found in the application’s own files'],
  ['line-indirect', 'Dashed line: only through a library or a matched setting name'],
  ['none', 'Inferred: worked out from indirect evidence'],
  ['none', 'Unresolved: the target could not be determined'],
  ['none', 'Shared or unattributed: no one application can be shown to have it'],
];

export function Legend({ categories }: { categories: Category[] }) {
  return (
    <ul className="graph-legend" aria-label="Legend">
      {categories.map((category) => (
        <li key={category}>
          <span className={`swatch swatch-${category}`} aria-hidden="true" />
          {CATEGORY_TEXT[category]}
        </li>
      ))}
      {MARKS.map(([mark, text]) => (
        <li key={text}>
          {mark !== 'none' && (
            <span className={`graph-mark graph-mark-${mark}`} aria-hidden="true" />
          )}
          {text}
        </li>
      ))}
    </ul>
  );
}
