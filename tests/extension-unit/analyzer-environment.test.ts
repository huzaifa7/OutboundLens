import { describe, expect, it } from 'vitest';
import {
  ANALYZER_ENVIRONMENT_ALLOW_LIST,
  ANALYZER_ENVIRONMENT_OVERRIDES,
  buildAnalyzerEnvironment,
} from '../../src/extension/src/analyzer/environment.ts';

const CANARY = 'OUTBOUNDLENS_CANARY_SECRET_9f3c';

describe('analyzer child environment (FR-023a, research R3)', () => {
  it('is exactly the research R3 allow-list', () => {
    expect([...ANALYZER_ENVIRONMENT_ALLOW_LIST].sort()).toEqual(
      [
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
      ].sort(),
    );
  });

  it('passes only allow-listed variables, plus the telemetry opt-outs', () => {
    const env = buildAnalyzerEnvironment({
      PATH: '/usr/bin',
      HOME: '/home/u',
      DOTNET_ROOT: '/opt/dotnet',
      OUTBOUNDLENS_CANARY: CANARY,
      GITHUB_TOKEN: CANARY,
      NODE_OPTIONS: '--inspect',
      DOTNET_CLI_TELEMETRY_OPTOUT: '0',
    });
    expect(env).toEqual({
      PATH: '/usr/bin',
      HOME: '/home/u',
      DOTNET_ROOT: '/opt/dotnet',
      DOTNET_CLI_TELEMETRY_OPTOUT: '1',
      DOTNET_NOLOGO: '1',
    });
    expect(JSON.stringify(env)).not.toContain(CANARY);
  });

  it('sets the telemetry opt-out variables', () => {
    expect(ANALYZER_ENVIRONMENT_OVERRIDES).toEqual({
      DOTNET_CLI_TELEMETRY_OPTOUT: '1',
      DOTNET_NOLOGO: '1',
    });
  });

  it('matches names case-insensitively, as Windows does, and uses the canonical name', () => {
    expect(buildAnalyzerEnvironment({ Path: 'C:\\bin', SYSTEMROOT: 'C:\\Windows' })).toMatchObject({
      PATH: 'C:\\bin',
      SystemRoot: 'C:\\Windows',
    });
  });

  it('skips undefined values', () => {
    expect(buildAnalyzerEnvironment({ PATH: undefined })).toEqual(ANALYZER_ENVIRONMENT_OVERRIDES);
  });
});
