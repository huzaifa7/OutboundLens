import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The ceiling of contracts/message-limits.md: serialised characters of one panel-to-host message. */
export const MESSAGE_CEILING = 1024 * 1024;

/** A marker no log line may ever hold (it stands for a payload). */
export const PAYLOAD_MARKER = 'MUTANT_PAYLOAD_MARKER_71e2';

export type Change =
  | 'drop-field'
  | 'add-field'
  | 'change-type'
  | 'oversize-string'
  | 'change-version'
  | 'change-type-name'
  | 'too-large';

export type Direction = 'panel-to-host' | 'host-to-panel';

export interface Mutant {
  readonly from: string;
  readonly change: Change;
  readonly direction: Direction;
  readonly message: unknown;
  /** The reason the router gives, where it gives one. */
  readonly expected: 'schema' | 'protocol_version' | 'type_not_allowed' | 'too_large';
}

const EXAMPLES = join('src', 'contracts', 'examples');
const PREFIX = 'webview-message--';

function load(folder: 'valid' | 'invalid'): { name: string; message: unknown }[] {
  const directory = join(EXAMPLES, folder);
  return readdirSync(directory)
    .filter((file) => file.startsWith(PREFIX) && file.endsWith('.json'))
    .sort()
    .map((file) => ({
      name: file,
      message: JSON.parse(readFileSync(join(directory, file), 'utf8')) as unknown,
    }));
}

export const validExamples = (): { name: string; message: unknown }[] => load('valid');
export const invalidExamples = (): { name: string; message: unknown }[] => load('invalid');

export const directionOf = (message: unknown): Direction =>
  (message as { type: string }).type.startsWith('host/') ? 'host-to-panel' : 'panel-to-host';

/** Every valid example changed in one way each. */
export function mutantsOf(): Mutant[] {
  const mutants: Mutant[] = [];
  for (const { name, message } of validExamples()) {
    const direction = directionOf(message);
    const copy = (): Record<string, unknown> => structuredClone(message) as Record<string, unknown>;
    const add = (change: Change, mutated: unknown, expected: Mutant['expected']): void => {
      mutants.push({ from: name, change, direction, message: mutated, expected });
    };

    const dropped = copy();
    delete dropped['payload'];
    add('drop-field', dropped, 'schema');

    add('add-field', { ...copy(), extra: PAYLOAD_MARKER }, 'schema');

    add('change-type', { ...copy(), payload: PAYLOAD_MARKER }, 'schema');

    add('oversize-string', { ...copy(), protocolVersion: PAYLOAD_MARKER.repeat(5_000) }, 'schema');

    add('change-version', { ...copy(), protocolVersion: '99.0' }, 'protocol_version');

    add(
      'change-type-name',
      { ...copy(), type: 'webview/exec', extra: PAYLOAD_MARKER },
      'type_not_allowed',
    );

    // A ceiling exists on the panel-to-host side only (contracts/message-limits.md).
    if (direction === 'panel-to-host') {
      add(
        'too-large',
        { ...copy(), extra: PAYLOAD_MARKER.repeat(MESSAGE_CEILING / 20) },
        'too_large',
      );
    }
  }
  return mutants;
}
