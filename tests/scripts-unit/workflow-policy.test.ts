import { describe, expect, it } from 'vitest';
import {
  asRecord,
  jobs,
  readYaml,
  steps,
  usesValues,
  workflowFiles,
  workflowText,
  type Yaml,
} from './lib/workflows.ts';

/** Workflow rules: FR-009, FR-011, FR-013 to FR-016, data-model.md §1.4–1.5, research R9–R11. */

const REQUIRED_WORKFLOWS = ['codeql.yml', 'dependency-review.yml'];
const PINNED_USES = /^\s*(?:-\s+)?uses:\s*[\w.-]+\/[\w./-]+@[0-9a-f]{40}\s+#\s*v\d+\.\d+\.\d+\s*$/;

/** The only write permission any workflow may hold, and where (FR-016). */
const ALLOWED_WRITES: Record<string, string[]> = { 'codeql.yml': ['security-events'] };

function permissionEntries(workflow: Yaml): [string, Yaml | string][] {
  const entries: [string, Yaml | string][] = [['<top>', workflow['permissions'] as Yaml | string]];
  for (const [name, job] of Object.entries(jobs(workflow))) {
    if (job['permissions'] !== undefined) entries.push([name, job['permissions'] as Yaml | string]);
  }
  return entries;
}

const triggers = (workflow: Yaml): Yaml => asRecord(workflow['on']);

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
      expect(lines.filter((l) => !PINNED_USES.test(l))).toEqual([]);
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

  it('analyses javascript-typescript, csharp and actions with build-mode none', () => {
    const analyze = jobs(workflow())['analyze'] ?? {};
    const include = asRecord(analyze['strategy'])['matrix'] as {
      include: { language: string; 'build-mode': string }[];
    };
    expect(include.include.map((e) => e.language).sort()).toEqual([
      'actions',
      'csharp',
      'javascript-typescript',
    ]);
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
});
