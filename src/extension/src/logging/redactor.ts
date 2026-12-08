/**
 * Masks the FR-025 sensitive-value classes before anything reaches a log (research R14):
 * credential-named keys, URL user information and query strings, connection strings,
 * environment-variable values and raw configuration (multi-line) content.
 */

export const REDACTED = '[REDACTED]';

/** Keys whose values are always masked. */
export const SENSITIVE_KEY_PATTERN =
  /(password|pwd|secret|token|key|connectionstring|sas|signature|credential)/i;

/** The shortest environment-variable value that is searched for and masked in free text. */
export const MIN_MASKED_ENVIRONMENT_VALUE_LENGTH = 8;

const MAX_STRING_LENGTH = 512;
const MAX_TYPE_LENGTH = 64;

// scheme://user:pass@host → scheme://[REDACTED]@host
const URL_USERINFO = /\b([a-z][a-z0-9+.-]*:\/\/)[^/\s@"'<>]+@/gi;
// ?query (up to whitespace, quote, angle bracket or #fragment)
const URL_QUERY = /(\b[a-z][a-z0-9+.-]*:\/\/[^\s"'<>?#]*)\?[^\s"'<>#]*/gi;
// key=value / key: value pairs (connection-string segments and free text) whose key looks sensitive.
const SENSITIVE_ASSIGNMENT =
  /(["']?[\w .-]*(?:password|pwd|secret|token|key|connectionstring|sas|signature|credential)[\w .-]*["']?\s*[=:]\s*)("[^"]*"|'[^']*'|[^;,\s&]+)/gi;
// Recognisable connection strings: several `name=value;` segments.
const CONNECTION_STRING =
  /\b(?:server|data source|host|endpoint|accountname|defaultendpointsprotocol|user id|username|uid|database|initial catalog)\s*=[^;\s]*;(?:[^;]*=[^;]*;?)+/gi;

export interface Redactor {
  text(value: string): string;
  fields(value: Readonly<Record<string, unknown>>): Record<string, unknown>;
}

export interface RedactorOptions {
  /** Values of the extension host's environment variables, masked wherever they appear. */
  environmentValues?: Iterable<string | undefined>;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function createRedactor(options: RedactorOptions = {}): Redactor {
  const values = [...(options.environmentValues ?? [])]
    .filter(
      (v): v is string => typeof v === 'string' && v.length >= MIN_MASKED_ENVIRONMENT_VALUE_LENGTH,
    )
    .sort((a, b) => b.length - a.length);
  const environmentPattern =
    values.length > 0 ? new RegExp(values.map(escapeRegExp).join('|'), 'g') : undefined;

  const text = (value: string): string => {
    if (/[\r\n]/.test(value)) return REDACTED; // raw configuration or other multi-line content
    let result = value;
    if (environmentPattern) result = result.replace(environmentPattern, REDACTED);
    result = result
      .replace(CONNECTION_STRING, REDACTED)
      .replace(URL_USERINFO, `$1${REDACTED}@`)
      .replace(URL_QUERY, `$1?${REDACTED}`)
      .replace(SENSITIVE_ASSIGNMENT, `$1${REDACTED}`);
    return result.length > MAX_STRING_LENGTH ? `${result.slice(0, MAX_STRING_LENGTH)}…` : result;
  };

  const value = (key: string, input: unknown, depth: number): unknown => {
    if (SENSITIVE_KEY_PATTERN.test(key)) return REDACTED;
    if (typeof input === 'string') return text(input);
    if (typeof input === 'number' || typeof input === 'boolean' || input === null) return input;
    if (input === undefined) return undefined;
    if (depth >= 4) return REDACTED;
    if (Array.isArray(input)) return input.map((item) => value('', item, depth + 1));
    if (typeof input === 'object') return object(input as Record<string, unknown>, depth + 1);
    return REDACTED;
  };

  const object = (
    input: Readonly<Record<string, unknown>>,
    depth: number,
  ): Record<string, unknown> =>
    Object.fromEntries(
      Object.entries(input)
        .map(([key, v]) => [text(key), value(key, v, depth)] as const)
        .filter(([, v]) => v !== undefined),
    );

  return { text, fields: (input) => object(input, 0) };
}

/**
 * The only facts recorded about a rejected message (FR-022, FR-025): its type, reduced to a safe
 * character set and at most 64 characters, and a reason code. The payload is never looked at.
 */
export function describeRejected(type: unknown, reason: string): { type: string; reason: string } {
  if (typeof type !== 'string') return { type: '<non-string>', reason };
  const safe = type.slice(0, MAX_TYPE_LENGTH).replace(/[^A-Za-z0-9/_.-]/g, '?');
  // A type is attacker-controlled text: one that looks like it carries a credential is masked whole.
  return { type: SENSITIVE_KEY_PATTERN.test(safe) ? REDACTED : safe, reason };
}
