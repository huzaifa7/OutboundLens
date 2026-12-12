import { describe, expect, it } from 'vitest';
import {
  describeBreach,
  type Breach,
  exceeded,
  LIMITS,
  missing,
  worstOf,
  type Figure,
  type Measure,
  type SizeName,
} from '../../scripts/lib/perf-check.ts';

const fig = (size: SizeName, measure: Measure, ...runs: number[]): Figure => ({
  size,
  measure,
  runs,
});

/** A full set of figures, each at half its limit. */
function allWithin(): Figure[] {
  return (['small', 'medium', 'large'] as const).flatMap((size) =>
    (Object.entries(LIMITS[size]) as [Measure, number][]).map(([measure, limit]) =>
      fig(size, measure, limit / 2, limit / 4),
    ),
  );
}

describe('the limits of SC-007 to SC-009', () => {
  it('are the numbers the spec gives', () => {
    expect(LIMITS.small).toMatchObject({ drawn: 1000, select: 100, pan: 100, inspect: 100 });
    expect(LIMITS.medium).toMatchObject({ drawn: 2000, select: 200, zoom: 200, search: 200 });
    expect(LIMITS.large).toMatchObject({ drawn: 2000, select: 500, filter: 500, inspect: 500 });
    expect(LIMITS.large['check-host']).toBe(200);
    expect(LIMITS.large['check-panel']).toBe(200);
  });
});

describe('holding figures to the limits', () => {
  it('passes figures inside the limits, and a figure exactly on a limit', () => {
    expect(exceeded(allWithin())).toEqual([]);
    expect(exceeded([fig('large', 'select', 500)])).toEqual([]);
  });

  it('fails a worst run over a limit and names it', () => {
    const found = exceeded([...allWithin(), fig('medium', 'pan', 10, 201, 20)]);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ size: 'medium', measure: 'pan', worst: 201, limit: 200 });
    expect(describeBreach(found[0] as Breach)).toBe('medium pan: worst 201 ms, limit 200 ms');
  });

  it('judges by the worst run, not the median', () => {
    expect(worstOf([1, 2, 900])).toBe(900);
    expect(exceeded([fig('small', 'select', 1, 1, 1, 1, 101)])).toHaveLength(1);
  });

  it('holds the message check to its limit on the large size only', () => {
    expect(exceeded([fig('large', 'check-host', 201)])).toHaveLength(1);
    expect(exceeded([fig('large', 'check-panel', 201)])).toHaveLength(1);
    expect(exceeded([fig('small', 'check-host', 5000)])).toEqual([]);
  });

  it('never fails the stress size', () => {
    expect(
      exceeded([fig('stress-5000', 'drawn', 600_000), fig('stress-5000', 'select', 99_999)]),
    ).toEqual([]);
  });

  it('says what has not been measured, so measuring nothing cannot pass', () => {
    expect(missing(allWithin())).toEqual([]);
    expect(missing([])).toContain('small drawn');
    expect(missing([])).toContain('large check-panel');
    expect(missing(allWithin().filter((f) => f.measure !== 'zoom'))).toEqual([
      'small zoom',
      'medium zoom',
      'large zoom',
    ]);
    expect(
      missing([...allWithin().filter((f) => f.size !== 'large'), fig('large', 'drawn')]),
    ).toContain('large drawn');
  });
});
