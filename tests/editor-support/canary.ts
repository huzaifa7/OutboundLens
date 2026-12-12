/** The planted secret (also exported by `harness.ts`; kept here so unit tests need not load `vscode`). */
export const CANARY_VALUE = 'OUTBOUNDLENS_CANARY_SECRET_9f3c';

/** Shortest run of canary characters that counts as a leak when it appears on its own. */
export const MIN_PIECE = 8;

/** Every run of `minLength` or more characters inside `secret`, longest first. */
export function piecesOf(secret: string, minLength: number = MIN_PIECE): string[] {
  const pieces = new Set<string>();
  for (let length = secret.length; length >= minLength; length -= 1) {
    for (let start = 0; start + length <= secret.length; start += 1) {
      pieces.add(secret.slice(start, start + length));
    }
  }
  return [...pieces];
}

/**
 * The shortest piece of `secret` (of `minLength` or more characters) found in `text`, or undefined.
 * A whole canary, half a canary and a canary cut by truncation all count.
 */
export function findSecretPiece(
  text: string,
  secret: string = CANARY_VALUE,
  minLength: number = MIN_PIECE,
): string | undefined {
  // The shortest piece found is the smallest evidence; every longer piece contains a short one.
  const short = piecesOf(secret, minLength).filter((piece) => piece.length === minLength);
  return short.find((piece) => text.includes(piece));
}
