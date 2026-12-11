import { describe, expect, it } from 'vitest';
import { NODE_HEIGHT, NODE_WIDTH } from '../../src/webview/src/graph/arrange.ts';
import { openingView, READABLE_ZOOM } from '../../src/webview/src/graph/opening.ts';

/** Two nodes at opposite corners of a drawing this big. */
const corners = (width: number, height: number) => [
  { x: 0, y: 0 },
  { x: width - NODE_WIDTH, y: height - NODE_HEIGHT },
];

describe('the view a graph opens with', () => {
  it('shows a small graph whole, centred and no larger than life', () => {
    const view = openingView(corners(400, 200), 1000, 800);

    expect(view).toEqual({ x: 300, y: 300, zoom: 1 });
  });

  it('shrinks to show the whole graph while names stay readable', () => {
    const { x, y, zoom } = openingView(corners(1400, 600), 1100, 800);

    expect(zoom).toBeGreaterThan(READABLE_ZOOM);
    expect(zoom).toBeLessThan(1);
    expect(x).toBeGreaterThan(0);
    expect(x + 1400 * zoom).toBeLessThan(1100);
    expect(y + 600 * zoom).toBeLessThan(800);
  });

  it('never shrinks so far that names are left out', () => {
    expect(openingView(corners(5000, 4000), 1000, 800).zoom).toBe(READABLE_ZOOM);
  });

  it('starts a graph too big for the view at its top left, where the applications are', () => {
    const { x, y } = openingView(corners(5000, 4000), 1000, 800);

    expect(x).toBe(16);
    expect(y).toBe(16);
  });

  it('centres the direction that does fit', () => {
    const { x, y } = openingView(corners(1000, 4000), 1000, 800);

    expect(x).toBe(250);
    expect(y).toBe(16);
  });

  it('allows for nodes left of and above where the graph started', () => {
    const { x, y, zoom } = openingView(
      [
        { x: -3000, y: -2000 },
        { x: 3000, y: 2000 },
      ],
      1000,
      800,
    );

    expect(x - 3000 * zoom).toBe(16);
    expect(y - 2000 * zoom).toBe(16);
  });

  it('has nothing to move to without nodes', () => {
    expect(openingView([], 1000, 800)).toEqual({ x: 0, y: 0, zoom: 1 });
  });
});
