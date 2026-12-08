/** Parses `--flag value` and boolean `--flag` options; rejects anything else. */
export interface ArgSpec {
  values: readonly string[];
  flags: readonly string[];
}

export type ParsedArgs =
  { ok: true; values: Record<string, string>; flags: Set<string> } | { ok: false; error: string };

export function parseArgs(argv: readonly string[], spec: ArgSpec): ParsedArgs {
  const values: Record<string, string> = {};
  const flags = new Set<string>();
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] ?? '';
    if (spec.flags.includes(arg)) {
      flags.add(arg);
    } else if (spec.values.includes(arg)) {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith('--'))
        return { ok: false, error: `${arg} needs a value` };
      values[arg] = value;
      i++;
    } else {
      return { ok: false, error: `Unknown argument: ${arg}` };
    }
  }
  return { ok: true, values, flags };
}
