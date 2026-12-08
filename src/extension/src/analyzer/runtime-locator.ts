import { isAbsolute } from 'node:path';
import type { Diagnostic } from '@outboundlens/contracts';
import type { RunResult } from './child-process.ts';
import { analyzerDiagnostic } from './diagnostics.ts';

export type { RunResult } from './child-process.ts';

/** The analyzer targets net10.0 with RollForward=Major, so any runtime of major 10 or later works (research R5). */
export const MIN_RUNTIME_MAJOR = 10;

export type RuntimeLocation =
  { ok: true; command: string; version: string } | { ok: false; diagnostic: Diagnostic };

export interface RuntimeLocatorDeps {
  /** The `outboundLens.dotnetPath` value from user or machine settings only (FR-023b). */
  configuredPath(): string | undefined;
  run(command: string, args: readonly string[], env: Record<string, string>): Promise<RunResult>;
  environment(): Record<string, string>;
}

/** Microsoft.NETCore.App versions listed by `dotnet --list-runtimes`, in listed order. */
export function parseRuntimeVersions(listing: string): string[] {
  return [...listing.matchAll(/^Microsoft\.NETCore\.App (\d+\.\d+\.\d+\S*) /gm)].map(
    (m) => m[1] ?? '',
  );
}

function compareVersions(a: string, b: string): number {
  const parts = (v: string): number[] => v.split(/[.-]/).slice(0, 3).map(Number);
  const [pa, pb] = [parts(a), parts(b)];
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** Finds `dotnet`: the configured absolute path if set, otherwise `dotnet` resolved from PATH. */
export async function locateRuntime(deps: RuntimeLocatorDeps): Promise<RuntimeLocation> {
  const configured = deps.configuredPath()?.trim();
  if (configured && !isAbsolute(configured)) {
    return {
      ok: false,
      diagnostic: analyzerDiagnostic(
        'analyzer.runtime_not_found',
        'outboundLens.dotnetPath must be an absolute path',
      ),
    };
  }
  const command = configured || 'dotnet';
  const result = await deps.run(command, ['--list-runtimes'], deps.environment());
  if (result.kind === 'error') {
    return { ok: false, diagnostic: analyzerDiagnostic('analyzer.runtime_not_found', result.code) };
  }
  if (result.exitCode !== 0) {
    return {
      ok: false,
      diagnostic: analyzerDiagnostic(
        'analyzer.runtime_not_found',
        `dotnet exited ${String(result.exitCode)}`,
      ),
    };
  }
  const usable = parseRuntimeVersions(result.stdout)
    .filter((v) => Number(v.split('.')[0]) >= MIN_RUNTIME_MAJOR)
    .sort(compareVersions);
  const version = usable.at(-1);
  if (!version) {
    return { ok: false, diagnostic: analyzerDiagnostic('analyzer.runtime_not_found') };
  }
  return { ok: true, command, version };
}
