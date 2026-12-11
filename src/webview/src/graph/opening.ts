import { NODE_HEIGHT, NODE_WIDTH, type Position } from './arrange.ts';

/** Below this zoom the text in a node is too small to read, so it is left out. */
export const READABLE_ZOOM = 0.5;

/** How much more room than the drawing itself a whole view keeps around it. */
const PADDED = 1.1;
/** The space left before the first node when the graph does not all fit. */
const MARGIN = 16;

/**
 * The view a graph is first shown with: the whole of it if that leaves names readable, and
 * otherwise as much as does, starting at the top left where the applications are. Fit to view still
 * shows everything.
 */
export function openingView(
  positions: Iterable<Position>,
  width: number,
  height: number,
): { x: number; y: number; zoom: number } {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const { x, y } of positions) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x + NODE_WIDTH);
    bottom = Math.max(bottom, y + NODE_HEIGHT);
  }
  if (right < left) return { x: 0, y: 0, zoom: 1 };

  const wide = right - left;
  const tall = bottom - top;
  const whole = Math.min(width / (wide * PADDED), height / (tall * PADDED));
  const zoom = Math.min(1, Math.max(READABLE_ZOOM, whole));
  const place = (start: number, size: number, room: number): number =>
    (size * zoom <= room ? (room - size * zoom) / 2 : MARGIN) - start * zoom;
  return { x: place(left, wide, width), y: place(top, tall, height), zoom };
}
