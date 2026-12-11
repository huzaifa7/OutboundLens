/**
 * Which editor column a file opened from the inspector goes in (contracts/source-navigation.md,
 * "Column"): never the one OutboundLens is in, and the same one as last time while it can be.
 * Columns are numbered from 1, left to right; `beside` asks for a new one next to OutboundLens.
 */
export function editorColumn<Column extends number>(
  open: readonly Column[],
  panel: Column | undefined,
  last: Column | undefined,
): Column | 'beside' {
  if (panel === undefined) return 'beside';
  if (last !== undefined && last !== panel && open.includes(last)) return last;
  const nearestFirst = [...open].sort((a, b) => Math.abs(a - panel) - Math.abs(b - panel));
  return (
    nearestFirst.find((column) => column > panel) ??
    nearestFirst.find((column) => column < panel) ??
    'beside'
  );
}
