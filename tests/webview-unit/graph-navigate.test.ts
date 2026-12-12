import { describe, expect, it } from 'vitest';
import { neighbour } from '../../src/webview/src/graph/navigate.ts';

/** Two applications on the left and two columns of dependencies. */
const GRID = new Map([
  ['a1', { x: 0, y: 0 }],
  ['a2', { x: 0, y: 84 }],
  ['d1', { x: 460, y: 0 }],
  ['d2', { x: 460, y: 112 }],
  ['d3', { x: 460, y: 196 }],
  ['e1', { x: 720, y: 0 }],
]);

describe('arrow keys in the graph', () => {
  it.each([
    ['a1', 'down', 'a2'],
    ['a2', 'up', 'a1'],
    ['d1', 'down', 'd2'],
    ['d3', 'up', 'd2'],
  ] as const)('from %s, %s goes along the column to %s', (from, direction, to) => {
    expect(neighbour(GRID, from, direction)).toBe(to);
  });

  it.each([
    ['a1', 'right', 'd1'],
    ['a2', 'right', 'd2'],
    ['d3', 'left', 'a2'],
    ['d2', 'right', 'e1'],
    ['e1', 'left', 'd1'],
  ] as const)('from %s, %s goes to the nearest node in the next column', (from, direction, to) => {
    expect(neighbour(GRID, from, direction)).toBe(to);
  });

  it.each([
    ['a1', 'up'],
    ['a2', 'down'],
    ['a1', 'left'],
    ['e1', 'right'],
    ['e1', 'down'],
  ] as const)('from %s, %s goes nowhere', (from, direction) => {
    expect(neighbour(GRID, from, direction)).toBeUndefined();
  });

  it('treats a node moved a little sideways as still in its column', () => {
    const moved = new Map(GRID).set('d2', { x: 500, y: 112 });

    expect(neighbour(moved, 'd1', 'down')).toBe('d2');
    expect(neighbour(moved, 'd2', 'down')).toBe('d3');
  });

  it('can reach a node moved away on its own', () => {
    const moved = new Map(GRID).set('d3', { x: 2000, y: 900 });

    expect(neighbour(moved, 'e1', 'right')).toBe('d3');
    expect(neighbour(moved, 'd3', 'left')).toBe('e1');
  });

  it('does nothing sideways when there is only one column', () => {
    const one = new Map([
      ['a1', { x: 0, y: 0 }],
      ['a2', { x: 0, y: 84 }],
    ]);

    expect(neighbour(one, 'a1', 'right')).toBeUndefined();
    expect(neighbour(one, 'a1', 'left')).toBeUndefined();
  });

  it('does nothing for a node that is not there', () => {
    expect(neighbour(GRID, 'zz', 'down')).toBeUndefined();
  });
});

describe('arrow keys with only the shown nodes (F7, FR-013)', () => {
  /** The grid with d2 left out: a filter has hidden it. */
  const SHOWN = new Map([...GRID].filter(([id]) => id !== 'd2'));

  it('goes past the gap to the next shown node', () => {
    expect(neighbour(SHOWN, 'd1', 'down')).toBe('d3');
    expect(neighbour(SHOWN, 'd3', 'up')).toBe('d1');
  });

  it('never goes to a node that is not there', () => {
    expect(neighbour(SHOWN, 'a2', 'right')).not.toBe('d2');
  });
});
