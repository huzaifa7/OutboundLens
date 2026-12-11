import { describe, expect, it } from 'vitest';
import type { ScanResultsPayload } from '@outboundlens/contracts';
import {
  arrange,
  NODE_HEIGHT,
  NODE_WIDTH,
  type Position,
} from '../../src/webview/src/graph/arrange.ts';
import { describeGraph, type GraphDescription } from '../../src/webview/src/graph/describe.ts';
import attributionScan from './recorded/attribution.json';
import classificationScan from './recorded/classification.json';

const CATEGORIES = ['http-api', 'database', 'messaging', 'cache', 'storage', 'other'] as const;
const id = (prefix: string, index: number): string => prefix + String(index).padStart(31, '0');

function graph(applications: number, dependencies: number): GraphDescription {
  return {
    applications: Array.from({ length: applications }, (_, i) => ({
      id: id('a', i),
      name: `App ${String(i).padStart(4, '0')}`,
      kinds: 'Worker service',
    })),
    dependencies: Array.from({ length: dependencies }, (_, i) => ({
      id: id('d', i),
      name: `dep-${String((i * 7) % dependencies)}.invalid`,
      category: CATEGORIES[(i * 5) % CATEGORIES.length] ?? 'other',
      status: 'confirmed',
      reasons: [],
    })),
    lines: [],
    categories: [...CATEGORIES],
  };
}

const overlaps = (a: Position, b: Position): boolean =>
  Math.abs(a.x - b.x) < NODE_WIDTH && Math.abs(a.y - b.y) < NODE_HEIGHT;

function overlapping(positions: Map<string, Position>, among?: Set<string>): string[] {
  const all = [...positions];
  return all.flatMap(([first, a], index) =>
    all
      .slice(index + 1)
      .filter(
        ([second, b]) => (!among || !among.has(first) || !among.has(second)) && overlaps(a, b),
      )
      .map(([second]) => `${first} ${second}`),
  );
}

const xs = (positions: Map<string, Position>, nodes: { id: string }[]): number[] =>
  nodes.map((node) => positions.get(node.id)?.x ?? Number.NaN);

describe('graph arrangement', () => {
  it.each([
    [0, 0],
    [1, 0],
    [10, 50],
    [50, 1000],
  ])('places %i applications and %i dependencies without overlap', (apps, deps) => {
    const description = graph(apps, deps);

    const positions = arrange(description);

    expect(positions.size).toBe(apps + deps);
    expect(overlapping(positions)).toEqual([]);
  });

  it('puts every application left of every dependency', () => {
    const description = graph(10, 60);

    const positions = arrange(description);

    expect(Math.max(...xs(positions, description.applications)) + NODE_WIDTH).toBeLessThan(
      Math.min(...xs(positions, description.dependencies)),
    );
  });

  it('wraps the dependencies into several columns', () => {
    const description = graph(2, 60);

    const columns = new Set(xs(arrange(description), description.dependencies));

    expect(columns.size).toBeGreaterThan(1);
    expect(columns.size).toBeLessThan(60);
  });

  it('keeps each category together, in the fixed order', () => {
    const description = graph(2, 60);
    const positions = arrange(description);
    const place = (node: { id: string }): Position => positions.get(node.id) ?? { x: 0, y: 0 };

    const read = [...description.dependencies]
      .sort((a, b) => place(a).x - place(b).x || place(a).y - place(b).y)
      .map((d) => CATEGORIES.indexOf(d.category));

    expect(read).toEqual([...read].sort((a, b) => a - b));
  });

  it('gives the same arrangement whatever order the nodes come in', () => {
    const description = graph(10, 60);
    const reversed = {
      ...description,
      applications: [...description.applications].reverse(),
      dependencies: [...description.dependencies].reverse(),
    };

    expect(Object.fromEntries(arrange(reversed))).toEqual(Object.fromEntries(arrange(description)));
  });

  it('leaves moved nodes where they were put, and places the others around them', () => {
    const description = graph(5, 40);
    const automatic = arrange(description);
    const first = description.dependencies[0]?.id ?? '';
    const other = description.dependencies[1]?.id ?? '';
    const application = description.applications[0]?.id ?? '';
    // Onto places that other nodes would have had.
    const taken = automatic.get(other) ?? { x: 0, y: 0 };
    const moved = new Map([
      [first, { x: taken.x + 10, y: taken.y + 5 }],
      [application, { x: -500, y: 12 }],
    ]);

    const positions = arrange(description, moved);

    expect(positions.get(first)).toEqual(moved.get(first));
    expect(positions.get(application)).toEqual(moved.get(application));
    expect(positions.size).toBe(45);
    expect(overlapping(positions, new Set(moved.keys()))).toEqual([]);
  });

  it('does not shift the other nodes when one is moved out of the way', () => {
    const description = graph(5, 40);
    const before = arrange(description);
    const first = description.dependencies[0]?.id ?? '';

    const after = arrange(description, new Map([[first, { x: 5000, y: 5000 }]]));

    after.delete(first);
    before.delete(first);
    expect(Object.fromEntries(after)).toEqual(Object.fromEntries(before));
  });

  it('ignores a moved position for a node that is not there', () => {
    const description = graph(1, 3);

    const positions = arrange(description, new Map([[id('f', 1), { x: 0, y: 0 }]]));

    expect(positions.size).toBe(4);
  });

  it.each([
    ['classification', classificationScan],
    ['attribution', attributionScan],
  ])('draws the %s fixture without overlap', (_, recorded) => {
    const description = describeGraph(recorded as unknown as ScanResultsPayload);

    const positions = arrange(description);

    expect(positions.size).toBe(description.applications.length + description.dependencies.length);
    expect(overlapping(positions)).toEqual([]);
  });
});
