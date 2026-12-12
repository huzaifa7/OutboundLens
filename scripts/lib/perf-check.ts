/**
 * The limits of spec SC-007 to SC-009 and the check that holds a set of figures to them
 * (Feature 9, FR-021). Pure: `scripts/measure-graph.ts` gathers the figures, this judges them.
 */

/** The reference sizes. `stress-5000` has figures and no limit (FR-023). */
export type SizeName = 'small' | 'medium' | 'large' | 'stress-5000';

export type Measure =
  | 'drawn'
  | 'select'
  | 'pan'
  | 'zoom'
  | 'filter'
  | 'search'
  | 'inspect'
  | 'check-host'
  | 'check-panel';

/** Every run of one measure on one size, in milliseconds. */
export interface Figure {
  readonly size: SizeName;
  readonly measure: Measure;
  readonly runs: readonly number[];
}

const INTERACTIONS: readonly Measure[] = ['select', 'pan', 'zoom', 'filter', 'search', 'inspect'];

function limitsFor(
  drawn: number,
  interaction: number,
  check?: number,
): Partial<Record<Measure, number>> {
  const limits: Partial<Record<Measure, number>> = { drawn };
  for (const measure of INTERACTIONS) limits[measure] = interaction;
  if (check !== undefined) {
    limits['check-host'] = check;
    limits['check-panel'] = check;
  }
  return limits;
}

/** Milliseconds. SC-007 (small), SC-008 (medium) and SC-009 (large, with the message check). */
export const LIMITS: Readonly<
  Record<Exclude<SizeName, 'stress-5000'>, Partial<Record<Measure, number>>>
> = {
  small: limitsFor(1000, 100),
  medium: limitsFor(2000, 200),
  large: limitsFor(2000, 500, 200),
};

export interface Breach {
  readonly size: SizeName;
  readonly measure: Measure;
  /** The longest of the repeated runs, which is the figure held against the limit. */
  readonly worst: number;
  readonly limit: number;
}

/** The longest of the repeated runs. */
export function worstOf(runs: readonly number[]): number {
  return runs.length === 0 ? 0 : Math.max(...runs);
}

/** The figures that are over their limit, each with its worst run. The stress size never appears. */
export function exceeded(figures: readonly Figure[]): Breach[] {
  const breaches: Breach[] = [];
  for (const figure of figures) {
    if (figure.size === 'stress-5000') continue;
    const limit = LIMITS[figure.size][figure.measure];
    if (limit === undefined) continue;
    const worst = worstOf(figure.runs);
    if (worst > limit) breaches.push({ size: figure.size, measure: figure.measure, worst, limit });
  }
  return breaches;
}

/** What `--check` prints for a breach, naming the size, the measure, the figure and the limit. */
export const describeBreach = (breach: Breach): string =>
  `${breach.size} ${breach.measure}: worst ${String(Math.round(breach.worst))} ms, limit ${String(breach.limit)} ms`;

/** Sizes that must have been measured, so a check that measured nothing cannot pass. */
export function missing(figures: readonly Figure[]): string[] {
  const absent: string[] = [];
  for (const size of ['small', 'medium', 'large'] as const) {
    for (const measure of Object.keys(LIMITS[size]) as Measure[]) {
      const found = figures.find((f) => f.size === size && f.measure === measure);
      if (found === undefined || found.runs.length === 0) absent.push(`${size} ${measure}`);
    }
  }
  return absent;
}
