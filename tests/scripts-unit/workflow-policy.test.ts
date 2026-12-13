import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  asRecord,
  jobs,
  readYaml,
  root,
  steps,
  usesValues,
  workflowFiles,
  workflowText,
  type Yaml,
} from './lib/workflows.ts';

/** Workflow rules: FR-009, FR-011, FR-013 to FR-016, data-model.md §1.4–1.5, research R9–R11. */

const REQUIRED_WORKFLOWS = ['ci.yml', 'codeql.yml', 'dependency-review.yml'];
const PINNED_USES = /^\s*(?:-\s+)?uses:\s*[\w.-]+\/[\w./-]+@[0-9a-f]{40}\s+#\s*v\d+\.\d+\.\d+\s*$/;

/** The only write permissions any workflow may hold, and where (FR-016, ADR 0012). */
const ALLOWED_WRITES: Record<string, string[]> = {
  'codeql.yml': ['security-events'],
  'publish.yml': ['id-token'],
};

function permissionEntries(workflow: Yaml): [string, Yaml | string][] {
  const entries: [string, Yaml | string][] = [['<top>', workflow['permissions'] as Yaml | string]];
  for (const [name, job] of Object.entries(jobs(workflow))) {
    if (job['permissions'] !== undefined) entries.push([name, job['permissions'] as Yaml | string]);
  }
  return entries;
}

const triggers = (workflow: Yaml): Yaml => asRecord(workflow['on']);

/** True when any C# source file exists outside tests/fixtures. */
function hasCSharpSource(dir = root): boolean {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (['node_modules', '.git', 'bin', 'obj', 'fixtures'].includes(entry.name)) continue;
      if (hasCSharpSource(path)) return true;
    } else if (entry.name.endsWith('.cs')) {
      return true;
    }
  }
  return false;
}
const runOf = (step: Yaml): string => (typeof step['run'] === 'string' ? step['run'] : '');

describe('workflow policy: every workflow', () => {
  it('the required workflows exist', () => {
    expect(workflowFiles()).toEqual(expect.arrayContaining(REQUIRED_WORKFLOWS));
  });

  describe.each(workflowFiles())('%s', (file) => {
    const workflow = readYaml(`.github/workflows/${file}`);

    it('pins every action to a 40-character SHA with a # vX.Y.Z comment (Workflow.actions)', () => {
      const lines = workflowText(file)
        .split(/\r?\n/)
        .filter((l) => /^\s*(?:-\s+)?uses:/.test(l));
      expect(lines.length).toBeGreaterThan(0);
      // A workflow of this repository (./) comes from the same commit and has nothing to pin.
      expect(lines.filter((l) => !PINNED_USES.test(l) && !/uses:\s*\.\//.test(l))).toEqual([]);
      expect(
        usesValues(workflow).filter((u) => !u.startsWith('./') && !/@[0-9a-f]{40}$/.test(u)),
      ).toEqual([]);
    });

    it('has no paths or paths-ignore trigger filters (Workflow.paths filters)', () => {
      for (const trigger of Object.values(triggers(workflow))) {
        expect(Object.keys(asRecord(trigger))).not.toContain('paths');
        expect(Object.keys(asRecord(trigger))).not.toContain('paths-ignore');
      }
    });

    it('never uses pull_request_target', () => {
      expect(Object.keys(triggers(workflow))).not.toContain('pull_request_target');
    });

    it('references no repository secrets (FR-016)', () => {
      expect(workflowText(file)).not.toMatch(/secrets\./);
    });

    it('declares least-privilege permissions (Workflow.permissions)', () => {
      const top = workflow['permissions'];
      expect(top, 'top-level permissions must be declared').toBeTypeOf('object');
      expect(asRecord(top)['contents']).toBe('read');
      const allowed = ALLOWED_WRITES[file] ?? [];
      for (const [scope, permissions] of permissionEntries(workflow)) {
        expect(typeof permissions, `${scope}: no write-all/read-all shorthand`).toBe('object');
        const writes = Object.entries(asRecord(permissions))
          .filter(([, level]) => level === 'write')
          .map(([name]) => name);
        expect(
          writes.filter((w) => !allowed.includes(w)),
          scope,
        ).toEqual([]);
      }
    });

    it('never requests pull-requests: write (FR-016, analysis I1 option A)', () => {
      for (const [, permissions] of permissionEntries(workflow)) {
        expect(asRecord(permissions)['pull-requests']).not.toBe('write');
      }
    });
  });
});

describe('codeql.yml (FR-009, research R11)', () => {
  const workflow = (): Yaml => readYaml('.github/workflows/codeql.yml');

  it('triggers on pull_request→main, push→main, a weekly schedule and workflow_dispatch', () => {
    const on = triggers(workflow());
    expect(Object.keys(on).sort()).toEqual([
      'pull_request',
      'push',
      'schedule',
      'workflow_dispatch',
    ]);
    expect(asRecord(on['pull_request'])['branches']).toEqual(['main']);
    expect(asRecord(on['push'])['branches']).toEqual(['main']);
    const schedule = on['schedule'] as { cron: string }[];
    expect(schedule).toHaveLength(1);
    expect(schedule[0]?.cron).toMatch(/^\S+ \S+ \* \* [0-6]$/);
  });

  it('declares contents: read, security-events: write and actions: read', () => {
    expect(workflow()['permissions']).toEqual({
      contents: 'read',
      'security-events': 'write',
      actions: 'read',
    });
  });

  it('analyses actions and javascript-typescript, plus csharp once C# source exists, with build-mode none', () => {
    // CodeQL's C# extractor fails on a repository with no C# source, so csharp is analysed from the
    // pull request that adds the analyzer onwards — and must be, once any non-fixture .cs file exists.
    const expected = [
      'actions',
      'javascript-typescript',
      ...(hasCSharpSource() ? ['csharp'] : []),
    ].sort();
    const analyze = jobs(workflow())['analyze'] ?? {};
    const include = asRecord(analyze['strategy'])['matrix'] as {
      include: { language: string; 'build-mode': string }[];
    };
    expect(include.include.map((e) => e.language).sort()).toEqual(expected);
    expect(include.include.every((e) => e['build-mode'] === 'none')).toBe(true);
    const init = steps(analyze).find((s) =>
      String(s['uses']).startsWith('github/codeql-action/init@'),
    );
    expect(asRecord(init?.['with'])['config-file']).toBe('./.github/codeql/codeql-config.yml');
  });

  it('ignores the fixtures', () => {
    expect(readYaml('.github/codeql/codeql-config.yml')['paths-ignore']).toEqual([
      'tests/fixtures/**',
    ]);
  });

  it('ends in the codeql-required aggregator (RequiredCheck.name)', () => {
    const gate = jobs(workflow())['codeql-required'];
    expect(gate?.['name']).toBe('codeql-required');
    expect(gate?.['needs']).toEqual(['analyze']);
    expect(gate?.['if']).toBe('always()');
    expect(JSON.stringify(steps(gate ?? {}))).toMatch(/needs\.analyze\.result/);
  });
});

describe('dependency-review.yml (FR-011)', () => {
  const workflow = (): Yaml => readYaml('.github/workflows/dependency-review.yml');

  it('triggers on pull_request→main only', () => {
    const on = triggers(workflow());
    expect(Object.keys(on)).toEqual(['pull_request']);
    expect(asRecord(on['pull_request'])['branches']).toEqual(['main']);
  });

  it('has contents: read only', () => {
    expect(workflow()['permissions']).toEqual({ contents: 'read' });
  });

  it('has a single job named dependency-review (RequiredCheck.name)', () => {
    const all = jobs(workflow());
    expect(Object.keys(all)).toEqual(['dependency-review']);
    expect(all['dependency-review']?.['name']).toBe('dependency-review');
  });

  // FR-011 has no scope exemption, and almost every package here is a devDependency. The
  // action's default checks runtime dependencies only, which let a high-severity devDependency
  // through in the T041 G5 probe.
  it('fails on high severity in every dependency scope (FR-011)', () => {
    const step = steps(jobs(workflow())['dependency-review'] ?? {}).find((s) =>
      String(s['uses']).startsWith('actions/dependency-review-action@'),
    );
    const inputs = asRecord(step?.['with']);
    expect(inputs['fail-on-severity']).toBe('high');
    expect(inputs['fail-on-scopes']).toBe('runtime, development, unknown');
  });
});

describe('ci.yml (FR-013 to FR-015b, research R10)', () => {
  const workflow = (): Yaml => readYaml('.github/workflows/ci.yml');
  const job = (name: string): Yaml => jobs(workflow())[name] ?? {};
  const stepUsing = (j: Yaml, action: string): Yaml | undefined =>
    steps(j).find((s) => String(s['uses']).startsWith(`${action}@`));

  it('triggers on exactly pull_request→main, push→main and workflow_dispatch (Workflow.triggers)', () => {
    const on = triggers(workflow());
    expect(Object.keys(on).sort()).toEqual(['pull_request', 'push', 'workflow_dispatch']);
    expect(on['pull_request']).toEqual({ branches: ['main'] });
    expect(on['push']).toEqual({ branches: ['main'] });
  });

  it('cancels superseded runs only for pull requests (FR-015b)', () => {
    const concurrency = asRecord(workflow()['concurrency']);
    expect(concurrency['group']).toBe(
      'ci-${{ github.workflow }}-${{ github.event.pull_request.number || github.sha }}',
    );
    expect(concurrency['cancel-in-progress']).toBe("${{ github.event_name == 'pull_request' }}");
  });

  it('has top-level permissions contents: read only', () => {
    expect(workflow()['permissions']).toEqual({ contents: 'read' });
  });

  it('runs build-test on ubuntu-latest and windows-latest with fail-fast: false (FR-015)', () => {
    const strategy = asRecord(job('build-test')['strategy']);
    expect(strategy['fail-fast']).toBe(false);
    expect(asRecord(strategy['matrix'])['os']).toEqual(['ubuntu-latest', 'windows-latest']);
    expect(job('build-test')['runs-on']).toBe('${{ matrix.os }}');
  });

  it('sets up Node from .nvmrc and .NET from global.json in both jobs', () => {
    for (const name of ['lint', 'build-test']) {
      expect(
        asRecord(stepUsing(job(name), 'actions/setup-node')?.['with'])['node-version-file'],
        name,
      ).toBe('.nvmrc');
      expect(
        asRecord(stepUsing(job(name), 'actions/setup-dotnet')?.['with'])['global-json-file'],
        name,
      ).toBe('global.json');
    }
  });

  it('installs exactly from the lockfiles (FR-018a)', () => {
    for (const name of ['lint', 'build-test']) {
      const runs = steps(job(name)).map((s) => runOf(s));
      expect(
        runs.some((r) => /^npm ci\b/m.test(r)),
        name,
      ).toBe(true);
      expect(
        runs.some((r) => /npm install\b/.test(r)),
        name,
      ).toBe(false);
    }
  });

  it('lint runs npm run check and dotnet format --verify-no-changes', () => {
    const runs = steps(job('lint')).map((s) => runOf(s));
    expect(runs).toContain('npm run check');
    expect(runs.some((r) => r.includes('dotnet format') && r.includes('--verify-no-changes'))).toBe(
      true,
    );
  });

  it('build-test builds, tests (under xvfb-run -a on Linux), packages and verifies the package', () => {
    const all = steps(job('build-test'));
    const runs = all.map((s) => runOf(s));
    for (const command of [
      'npm run setup:dotnet',
      'npm run build',
      'npm run package',
      'npm run package:verify',
    ]) {
      expect(runs, command).toContain(command);
    }
    const linuxTest = all.find((s) => s['run'] === 'xvfb-run -a npm test');
    expect(linuxTest?.['if']).toBe("runner.os == 'Linux'");
    const otherTest = all.find((s) => s['run'] === 'npm test');
    expect(otherTest?.['if']).toBe("runner.os != 'Linux'");
  });

  it('uploads the VSIX as an artifact', () => {
    const upload = stepUsing(job('build-test'), 'actions/upload-artifact');
    expect(asRecord(upload?.['with'])['path']).toBe('artifacts/*.vsix');
    expect(asRecord(upload?.['with'])['if-no-files-found']).toBe('error');
  });

  it('ends in the ci-required aggregator over lint, build-test and editor-minimum (RequiredCheck.name)', () => {
    const gate = job('ci-required');
    expect(gate['name']).toBe('ci-required');
    expect(gate['needs']).toEqual(['lint', 'build-test', 'editor-minimum']);
    expect(gate['if']).toBe('always()');
    const text = JSON.stringify(steps(gate));
    expect(text).toMatch(/needs\.lint\.result/);
    expect(text).toMatch(/needs\['build-test'\]\.result/);
    expect(text).toMatch(/needs\['editor-minimum'\]\.result/);
  });

  it('checks out without persisting credentials', () => {
    for (const name of ['lint', 'build-test']) {
      expect(
        asRecord(stepUsing(job(name), 'actions/checkout')?.['with'])['persist-credentials'],
        name,
      ).toBe(false);
    }
  });
});

describe('clean-checkout.yml (SC-005, quickstart.md §3)', () => {
  const workflow = (): Yaml => readYaml('.github/workflows/clean-checkout.yml');
  const job = (): Yaml => jobs(workflow())['clean-checkout'] ?? {};

  it('runs on manual dispatch only', () => {
    expect(Object.keys(triggers(workflow()))).toEqual(['workflow_dispatch']);
  });

  it('has top-level permissions contents: read only', () => {
    expect(workflow()['permissions']).toEqual({ contents: 'read' });
  });

  it('runs on Linux within the 30-minute SC-005 budget', () => {
    expect(asRecord(asRecord(job()['strategy'])['matrix'])['os']).toEqual(['ubuntu-latest']);
    expect(job()['timeout-minutes']).toBe(30);
  });

  it('uses no package cache, so downloads are timed', () => {
    for (const step of steps(job())) {
      expect(asRecord(step['with'])['cache'], String(step['name'])).toBeUndefined();
    }
  });

  it('runs the quickstart §3 flow with empty npm and NuGet caches, passing the ref through env', () => {
    const script = steps(job())
      .map((s) => runOf(s))
      .join('\n');
    for (const command of [
      'git clone --branch "$REF"',
      'npm run setup',
      'npm run build',
      'npm run check',
      'xvfb-run -a npm test',
      'npm run package',
      'npm run package:verify',
      'export npm_config_cache=',
      'export NUGET_PACKAGES=',
    ]) {
      expect(script, command).toContain(command);
    }
    expect(script).not.toContain('${{');
  });
});

describe('release-candidate.yml (Feature 10, spec FR-006, contracts/release-commands.md)', () => {
  const workflow = (): Yaml => readYaml('.github/workflows/release-candidate.yml');
  const job = (name: string): Yaml => jobs(workflow())[name] ?? {};
  const script = (name: string): string =>
    steps(job(name))
      .map((s) => runOf(s))
      .join('\n');

  it('runs by hand or from the publish workflow, with the revision as its one input', () => {
    const on = triggers(workflow());
    expect(Object.keys(on).sort()).toEqual(['workflow_call', 'workflow_dispatch']);
    for (const trigger of Object.values(on)) {
      expect(Object.keys(asRecord(asRecord(trigger)['inputs']))).toEqual(['revision']);
    }
  });

  it('can read the contents and nothing else', () => {
    expect(permissionEntries(workflow())).toEqual([['<top>', { contents: 'read' }]]);
  });

  it('builds the revision twice, compares the two and uploads the package', () => {
    const checkouts = steps(job('build'))
      .filter((s) => String(s['uses']).startsWith('actions/checkout@'))
      .map((s) => asRecord(s['with']));
    expect(checkouts).toHaveLength(2);
    expect(new Set(checkouts.map((c) => c['path'])).size).toBe(2);
    for (const checkout of checkouts) {
      expect(checkout['ref']).toBe('${{ inputs.revision }}');
      expect(checkout['persist-credentials']).toBe(false);
    }
    for (const command of [
      'SOURCE_DATE_EPOCH=',
      'npm run package',
      'npm run package:verify',
      'npm run release:manifest',
      'npm run release:reproduce',
      'sha256sum',
    ]) {
      expect(script('build'), command).toContain(command);
    }
    expect(script('build')).not.toContain('--allow-dirty');
  });

  it('installs that package on both systems and on both editors', () => {
    const install = job('clean-install');
    expect(install['needs']).toEqual(['build']);
    const strategy = asRecord(install['strategy']);
    expect(strategy['fail-fast']).toBe(false);
    expect(asRecord(strategy['matrix'])).toEqual({
      os: ['ubuntu-latest', 'windows-latest'],
      editor: ['minimum', 'current'],
    });
    expect(script('clean-install')).toContain('npm run release:install');
    expect(script('clean-install')).not.toContain('npm run package');
    expect(script('clean-install')).toContain('--no-network');
  });

  it('ends in a verdict that fails with any job, and publishes nothing', () => {
    expect(job('verdict')['needs']).toEqual(['build', 'clean-install']);
    expect(job('verdict')['if']).toBe('always()');
    const text = workflowText('release-candidate.yml');
    expect(text).not.toMatch(/vsce\s+publish|ovsx|gh\s+release|git\s+push|git\s+tag/);
  });

  it('never puts the typed revision into a script', () => {
    for (const name of ['build', 'clean-install', 'verdict']) {
      expect(script(name), name).not.toContain('inputs.revision');
    }
  });
});

describe('publish.yml (ADR 0012)', () => {
  const workflow = (): Yaml => readYaml('.github/workflows/publish.yml');
  const job = (name: string): Yaml => jobs(workflow())[name] ?? {};
  const script = (name: string): string =>
    steps(job(name))
      .map((s) => runOf(s))
      .join('\n');

  it('runs on a pushed version tag and nothing else', () => {
    expect(triggers(workflow())).toEqual({ push: { tags: ['v*'] } });
  });

  it('refuses a tag that is not the version or not on main, and runs the release check', () => {
    expect(script('gate')).toContain('"v$VERSION"');
    expect(script('gate')).toContain('git merge-base --is-ancestor "$GITHUB_SHA" origin/main');
    expect(script('gate')).toContain('npm run release:check');
  });

  it('builds and tests the tagged commit with the release-candidate workflow', () => {
    expect(job('candidate')['needs']).toEqual(['gate']);
    expect(job('candidate')['uses']).toBe('./.github/workflows/release-candidate.yml');
    expect(job('candidate')['with']).toEqual({ revision: '${{ github.sha }}' });
  });

  it('publishes the tested package after approval, without rebuilding or a stored token', () => {
    const publish = job('publish');
    expect(publish['needs']).toEqual(['candidate']);
    expect(publish['environment']).toBe('marketplace');
    expect(publish['permissions']).toEqual({ contents: 'read', 'id-token': 'write' });
    const runs = script('publish');
    expect(runs).toContain('sha256sum --check SHA256SUMS');
    expect(runs).toContain('vsce publish --oidc --packagePath');
    expect(runs).toContain('npm ci --ignore-scripts');
    expect(runs).not.toMatch(/npm run (build|package)|--pat|VSCE_PAT/);
  });

  it('gives the publishing identity to that one job only', () => {
    const holders = Object.entries(jobs(workflow()))
      .filter(([, j]) => asRecord(j['permissions'])['id-token'] === 'write')
      .map(([name]) => name);
    expect(holders).toEqual(['publish']);
    expect(asRecord(workflow()['permissions'])).toEqual({ contents: 'read' });
  });
});
