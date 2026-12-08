import { describe, expect, it } from 'vitest';
import { main, validateLines } from '../../scripts/validate-contract.ts';

const health = JSON.stringify({
  protocolVersion: '1.0',
  id: '6f1c2b4e-8a1d-4a53-9a0e-2d6f0e7b9c11',
  method: 'health',
  params: {},
});

describe('validate-contract', () => {
  it('reports one result per non-empty line', () => {
    const results = validateLines('analyzer-request', `${health}\r\n\n{"method":"health"}\n`);
    expect(results).toHaveLength(2);
    expect(results[0]).toEqual({ valid: true });
    expect(results[1]?.valid).toBe(false);
  });

  it('reports non-JSON lines without echoing them', () => {
    const [result] = validateLines('analyzer-request', 'not json SECRET');
    expect(result).toEqual({ valid: false, errors: [{ instancePath: '', keyword: 'json' }] });
  });

  it('never includes the document in error output', () => {
    const lines: string[] = [];
    main(['analyzer-request'], '{"protocolVersion":"1.0","secret":"CANARY_VALUE"}', (l) =>
      lines.push(l),
    );
    expect(lines.join('\n')).not.toContain('CANARY_VALUE');
  });

  it('exits 2 for an unknown schema name', () => {
    const lines: string[] = [];
    expect(main(['nope'], '', (l) => lines.push(l))).toBe(2);
    expect(lines[0]).toMatch(/^usage:/);
  });
});
