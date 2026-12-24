import { describe, expect, it } from 'vitest';
import {
  connectionsOf,
  isLocal,
  parseNetTcp,
  parseSample,
  parseSs,
  processHistory,
  processTree,
  repeatUntilSeen,
  readConnections,
} from '../../scripts/lib/connections.ts';

/** Which connections the editor has, and whether they leave the machine (spec FR-009, SC-006). */

const netTcp = JSON.stringify([
  { RemoteAddress: '127.0.0.1', RemotePort: 5000, State: 'Established', OwningProcess: 10 },
  { RemoteAddress: '93.184.216.34', RemotePort: 443, State: 'Established', OwningProcess: 11 },
  { RemoteAddress: '0.0.0.0', RemotePort: 0, State: 'Listen', OwningProcess: 10 },
]);

const ss = [
  'State  Recv-Q Send-Q Local Address:Port  Peer Address:Port Process',
  'ESTAB  0      0      127.0.0.1:41000     127.0.0.1:5000    users:(("code",pid=10,fd=4))',
  'ESTAB  0      0      10.0.0.5:41001      93.184.216.34:443 users:(("code",pid=11,fd=5),("x",pid=12,fd=1))',
  'ESTAB  0      0      [::1]:41002         [::1]:5001        users:(("dotnet",pid=13,fd=6))',
].join('\n');

describe('reading the connection list', () => {
  it('lists the Windows connections by process, without the listening sockets', () => {
    expect(parseNetTcp(netTcp)).toEqual([
      { pid: 10, remote: '127.0.0.1', port: 5000 },
      { pid: 11, remote: '93.184.216.34', port: 443 },
    ]);
  });

  it('reads a single Windows connection, which is not written as a list', () => {
    const one = { RemoteAddress: '::1', RemotePort: 1, State: 'Established', OwningProcess: 7 };
    expect(parseNetTcp(JSON.stringify(one))).toEqual([{ pid: 7, remote: '::1', port: 1 }]);
  });

  it('reads one moment of the Windows sampler', () => {
    const process = { ProcessId: 10, ParentProcessId: 1, Name: 'code', CommandLine: null };
    const line = JSON.stringify({ c: JSON.parse(netTcp) as unknown, p: [process] });
    expect(parseSample(line)).toEqual({
      connections: parseNetTcp(netTcp),
      processes: [{ pid: 10, parent: 1, command: 'code' }],
    });
    expect(() => parseSample('{}')).toThrow();
  });

  it('lists the Linux connections for every process that holds each', () => {
    expect(parseSs(ss)).toEqual([
      { pid: 10, remote: '127.0.0.1', port: 5000 },
      { pid: 11, remote: '93.184.216.34', port: 443 },
      { pid: 12, remote: '93.184.216.34', port: 443 },
      { pid: 13, remote: '::1', port: 5001 },
    ]);
  });

  it.each(['win32', 'linux'] as const)('fails on %s when the list cannot be read', (platform) => {
    const broken = (): Promise<string> => Promise.reject(new Error('no such command'));
    return expect(readConnections(platform, broken)).rejects.toThrow(
      'The connection list could not be read: no such command',
    );
  });

  it.each(['win32', 'linux'] as const)('fails on %s when the answer is not a list', (platform) =>
    expect(readConnections(platform, () => Promise.resolve(''))).rejects.toThrow(
      'The connection list could not be read',
    ),
  );
});

describe('what is local', () => {
  it.each(['127.0.0.1', '127.8.8.8', '::1', '::ffff:127.0.0.1'])('accepts %s', (address) => {
    expect(isLocal(address)).toBe(true);
  });

  it.each([
    '10.0.0.5',
    '192.168.1.1',
    '93.184.216.34',
    'fe80::1',
    '2606:4700::1',
    '127.0.0.1.example',
  ])('refuses %s', (address) => {
    expect(isLocal(address)).toBe(false);
  });
});

describe('which processes are the editor’s', () => {
  const processes = [
    { pid: 1, parent: 0, command: 'init' },
    { pid: 10, parent: 1, command: 'code --user-data-dir=/tmp/p/data' },
    { pid: 11, parent: 10, command: 'code --type=utility' },
    { pid: 13, parent: 11, command: 'dotnet OutboundLens.Analyzer.dll' },
    { pid: 20, parent: 1, command: 'browser' },
  ];

  it('takes the processes of the profile and all their children', () => {
    expect([...processTree(processes, [10])].sort()).toEqual([10, 11, 13]);
  });

  it('keeps a process that was handed to another parent when its own parent ended', () => {
    const history = processHistory();
    history.add([
      { pid: 10, parent: 1, command: 'editor' },
      { pid: 11, parent: 10, command: 'extension host' },
      { pid: 13, parent: 11, command: 'analyzer' },
    ]);
    // The editor is closing: its child now belongs to process 1.
    history.add([{ pid: 11, parent: 1, command: 'extension host' }]);
    expect([...processTree(history.all(), [10])].sort()).toEqual([10, 11, 13]);
    expect(history.command(11)).toBe('extension host');
  });

  it('gives the connections of those processes only', () => {
    const all = [
      { pid: 13, remote: '93.184.216.34', port: 443 },
      { pid: 20, remote: '93.184.216.34', port: 443 },
    ];
    expect(connectionsOf(all, processTree(processes, [10]))).toEqual([all[0]]);
  });
});

/** A scan of a small folder can start and end between two looks at the processes. */
describe('doing it again until the process has been seen', () => {
  const run = async (seenAfter: number, tries?: number) => {
    let done = 0;
    const repeats = await repeatUntilSeen(
      () => done >= seenAfter,
      () => {
        done += 1;
        return Promise.resolve();
      },
      tries,
    );
    return { done, repeats };
  };

  it('does nothing when it was seen the first time', async () => {
    expect(await run(0)).toEqual({ done: 0, repeats: 0 });
  });

  it('stops as soon as it has been seen', async () => {
    expect(await run(2)).toEqual({ done: 2, repeats: 2 });
  });

  it('gives up after ten more times, leaving the check to fail', async () => {
    expect(await run(99)).toEqual({ done: 10, repeats: 10 });
  });
});
