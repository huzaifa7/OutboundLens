/** How long to wait before looking, and how many times to look. */
const GAP_MS = 200;
const LOOKS = 2;

export interface FocusDeps {
  /** The column of the editor group that is active now. */
  activeColumn(): number | undefined;
  /** Shows the file again, asking for the keyboard. */
  showAgain(): PromiseLike<unknown>;
  wait(ms: number): PromiseLike<void>;
  /** Whether something else has been opened, or OutboundLens asked for, since this file was. */
  stale(): boolean;
}

/**
 * VS Code 1.149 can make the group of the OutboundLens panel the active one again a moment after a
 * file has opened beside it, so the keyboard does not stay with the file (finding R-012, KI-021).
 * Looks twice, 200 ms apart, and shows the file again each time the panel's group is the active one.
 * A group the person moved to is left alone, and it stops once something else was opened or
 * OutboundLens was asked for. Returns how many times the file was shown again.
 */
export async function settleFocus(
  fileColumn: number | undefined,
  panelColumn: number | undefined,
  deps: FocusDeps,
): Promise<number> {
  if (fileColumn === undefined || panelColumn === undefined || fileColumn === panelColumn) return 0;
  let again = 0;
  for (let look = 0; look < LOOKS; look += 1) {
    await deps.wait(GAP_MS);
    if (deps.stale()) break;
    if (deps.activeColumn() !== panelColumn) continue;
    await deps.showAgain();
    again += 1;
  }
  return again;
}
