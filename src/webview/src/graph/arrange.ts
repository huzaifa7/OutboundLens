import { CATEGORY_ORDER, type GraphDescription } from './describe.ts';

/**
 * Where each node goes (F5 research R3): applications in one column on the left, dependencies to the
 * right, grouped by category and filling columns from top to bottom. Nodes the user has moved stay
 * where they were put; only a node whose place one of them covers goes somewhere else.
 */
export interface Position {
  x: number;
  y: number;
}

export const NODE_WIDTH = 220;
export const NODE_HEIGHT = 64;

const ROW = NODE_HEIGHT + 20;
const COLUMN = NODE_WIDTH + 40;
/** Between the applications and the first column of dependencies, where the lines spread out. */
const GAP = 240;
/** Extra space above a category that starts part of the way down a column. */
const CATEGORY_SPACE = 28;
/** The fewest rows a column holds before the next one starts. */
const MIN_ROWS = 8;

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const byName = (a: { id: string; name: string }, b: { id: string; name: string }): number =>
  compare(a.name, b.name) || compare(a.id, b.id);

const overlaps = (a: Position, b: Position): boolean =>
  Math.abs(a.x - b.x) < NODE_WIDTH && Math.abs(a.y - b.y) < NODE_HEIGHT;

/** Every node's place when nothing has been moved. */
function automatic(description: GraphDescription): Map<string, Position> {
  const positions = new Map<string, Position>(
    [...description.applications]
      .sort(byName)
      .map(({ id }, index) => [id, { x: 0, y: index * ROW }]),
  );

  const dependencies = [...description.dependencies].sort(
    (a, b) =>
      CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category) || byName(a, b),
  );
  // Columns grow with the square root of the count, so a large graph stays roughly screen-shaped.
  const rows = Math.max(MIN_ROWS, Math.ceil(Math.sqrt(dependencies.length * 3)));
  const bottom = rows * ROW;
  let x = NODE_WIDTH + GAP;
  let y = 0;
  let category: string | undefined;
  for (const dependency of dependencies) {
    if (category !== undefined && dependency.category !== category && y > 0) y += CATEGORY_SPACE;
    category = dependency.category;
    if (y >= bottom) {
      x += COLUMN;
      y = 0;
    }
    positions.set(dependency.id, { x, y });
    y += ROW;
  }
  return positions;
}

export function arrange(
  description: GraphDescription,
  moved: ReadonlyMap<string, Position> = new Map(),
): Map<string, Position> {
  const positions = automatic(description);
  const put = [...moved].filter(([id]) => positions.has(id));
  if (put.length === 0) return positions;

  const covered = (position: Position, others: Position[]): boolean =>
    others.some((other) => overlaps(position, other));
  const placed = put.map(([, position]) => position);
  const displaced: [string, Position][] = [];
  const staying: Position[] = [];
  for (const [id, position] of positions) {
    if (moved.has(id)) continue;
    if (covered(position, placed)) displaced.push([id, position]);
    else staying.push(position);
  }
  const taken = [...placed, ...staying];
  for (const [id, { x, y }] of displaced) {
    const position = { x, y };
    while (covered(position, taken)) position.y += ROW;
    positions.set(id, position);
    taken.push(position);
  }
  for (const [id, position] of put) positions.set(id, position);
  return positions;
}
