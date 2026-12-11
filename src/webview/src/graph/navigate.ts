import { NODE_WIDTH, type Position } from './arrange.ts';

/**
 * Where the arrow keys go (F5 contracts/graph-view.md "Keyboard"). Nodes whose left edges are within
 * half a node of each other count as one column, so a node nudged sideways stays in its column.
 */
export type Direction = 'up' | 'down' | 'left' | 'right';

type Placed = [id: string, position: Position];

function columns(positions: ReadonlyMap<string, Position>): Placed[][] {
  const result: Placed[][] = [];
  let start = Number.NEGATIVE_INFINITY;
  for (const placed of [...positions].sort(([, a], [, b]) => a.x - b.x)) {
    if (placed[1].x - start >= NODE_WIDTH / 2) {
      result.push([]);
      start = placed[1].x;
    }
    result.at(-1)?.push(placed);
  }
  for (const column of result) {
    column.sort(([a, p], [b, q]) => p.y - q.y || p.x - q.x || (a < b ? -1 : 1));
  }
  return result;
}

export function neighbour(
  positions: ReadonlyMap<string, Position>,
  from: string,
  direction: Direction,
): string | undefined {
  const all = columns(positions);
  const index = all.findIndex((column) => column.some(([id]) => id === from));
  const column = all[index];
  const here = positions.get(from);
  if (!column || !here) return undefined;
  if (direction === 'up' || direction === 'down') {
    const row = column.findIndex(([id]) => id === from);
    return column[row + (direction === 'up' ? -1 : 1)]?.[0];
  }
  const distance = ([, position]: Placed): number => Math.abs(position.y - here.y);
  return all[index + (direction === 'left' ? -1 : 1)]?.reduce((best, next) =>
    distance(next) < distance(best) ? next : best,
  )[0];
}
