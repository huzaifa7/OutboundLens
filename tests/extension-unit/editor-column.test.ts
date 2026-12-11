import { describe, expect, it } from 'vitest';
import { editorColumn } from '../../src/extension/src/scan/editor-column.ts';

/** Columns are numbered from 1, left to right (contracts/source-navigation.md, "Column"). */
describe('where a file opens from the inspector', () => {
  it.each([
    ['the one used last time', [1, 2, 3], 1, 3, 3],
    ['the one used last time, on the left', [1, 2, 3], 2, 1, 1],
    ['the nearest on the right, the first time', [1, 2, 3, 4], 2, undefined, 3],
    ['the nearest on the right when the last one has closed', [1, 2], 1, 5, 2],
    ['the nearest on the right when OutboundLens moved into the last one', [1, 2, 3], 2, 2, 3],
    ['the nearest on the left when there is none on the right', [1, 2, 3], 3, undefined, 2],
    ['a new one when OutboundLens is alone', [1], 1, undefined, 'beside'],
    ['a new one when OutboundLens is alone in what was the last one', [2], 2, 2, 'beside'],
    [
      'a new one when it is not known where OutboundLens is',
      [1, 2],
      undefined,
      undefined,
      'beside',
    ],
  ] as const)('is %s', (_, open, panel, last, expected) => {
    expect(editorColumn<number>(open, panel, last)).toBe(expected);
  });
});
