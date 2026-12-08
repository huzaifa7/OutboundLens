// Bootstrap check: plain JavaScript (no TypeScript syntax) so an old Node.js reports a clear
// message instead of a syntax error (research R13). It runs before every .ts script.
import process from 'node:process';

const MINIMUM_MAJOR = 24;

/**
 * @param {string} version A Node.js version such as "24.3.0".
 * @returns {string | null} An error message, or null when the version is supported.
 */
export function checkNodeVersion(version) {
  const major = Number(String(version).split('.')[0]);
  if (Number.isInteger(major) && major >= MINIMUM_MAJOR) return null;
  return (
    'Node.js ' +
    String(MINIMUM_MAJOR) +
    ' LTS or later is required (found ' +
    String(version) +
    '). See docs/development.md.'
  );
}

/**
 * @param {string} [version]
 * @param {(code: number) => void} [exit]
 * @param {(message: string) => void} [error]
 */
export function main(
  version = process.versions.node,
  exit = (code) => process.exit(code),
  error = (message) => {
    console.error(message);
  },
) {
  const message = checkNodeVersion(version);
  if (message !== null) {
    error(message);
    exit(2);
  }
}

const invokedPath = process.argv[1];
if (invokedPath !== undefined && /check-node\.mjs$/.test(invokedPath)) {
  main();
}
