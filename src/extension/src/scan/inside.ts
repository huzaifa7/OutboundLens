import { isAbsolute, relative, sep } from 'node:path';

/** Whether a path is in a folder, going by how the two are written. */
export function isInside(folder: string, path: string): boolean {
  const inside = relative(folder, path);
  return inside !== '..' && !inside.startsWith(`..${sep}`) && !isAbsolute(inside);
}
