/**
 * The analyzer's child environment (FR-023a, research R3; documented in docs/development.md): only
 * the variables needed to find and start the .NET runtime and to provide a temporary directory.
 * The extension host's environment is never passed through wholesale.
 */
export const ANALYZER_ENVIRONMENT_ALLOW_LIST: readonly string[] = Object.freeze([
  'PATH',
  'DOTNET_ROOT',
  'DOTNET_ROOT(x86)',
  'DOTNET_ROOT_X64',
  'TEMP',
  'TMP',
  'TMPDIR',
  'HOME',
  'USERPROFILE',
  'LOCALAPPDATA',
  'SystemRoot',
  'windir',
  'ComSpec',
  'LANG',
  'LC_ALL',
]);

/** Always set: no .NET telemetry and no first-run banner. */
export const ANALYZER_ENVIRONMENT_OVERRIDES: Readonly<Record<string, string>> = Object.freeze({
  DOTNET_CLI_TELEMETRY_OPTOUT: '1',
  DOTNET_NOLOGO: '1',
});

/** Builds the child environment from `source` (normally `process.env`); names match case-insensitively. */
export function buildAnalyzerEnvironment(
  source: Readonly<Record<string, string | undefined>>,
): Record<string, string> {
  const byUpperName = new Map<string, string>();
  for (const [name, value] of Object.entries(source)) {
    if (value !== undefined) byUpperName.set(name.toUpperCase(), value);
  }
  const env: Record<string, string> = {};
  for (const name of ANALYZER_ENVIRONMENT_ALLOW_LIST) {
    const value = byUpperName.get(name.toUpperCase());
    if (value !== undefined) env[name] = value;
  }
  return { ...env, ...ANALYZER_ENVIRONMENT_OVERRIDES };
}
