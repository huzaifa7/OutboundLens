/**
 * The open network connections of a set of processes, for the check that nothing leaves the machine
 * (Feature 10, research R7). A list that cannot be read is an error, never an empty list.
 */
import { execFile, spawn } from 'node:child_process';
import { isIPv4 } from 'node:net';
import { createInterface } from 'node:readline';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';
import { CIM_PROCESSES, parseCim, readProcesses, type ProcessInfo } from './processes.ts';

export interface Connection {
  pid: number;
  remote: string;
  port: number;
}

export function parseNetTcp(json: string): Connection[] {
  interface Row {
    RemoteAddress: string;
    RemotePort: number;
    State: string | number;
    OwningProcess: number;
  }
  const read = JSON.parse(json) as Row | Row[];
  return (Array.isArray(read) ? read : [read])
    .filter((row) => !/^(listen|bound)$/i.test(String(row.State)) && row.RemotePort !== 0)
    .map((row) => ({ pid: row.OwningProcess, remote: row.RemoteAddress, port: row.RemotePort }));
}

export function parseSs(listing: string): Connection[] {
  const [header = '', ...lines] = listing.split('\n');
  if (!header.includes('Peer Address')) throw new Error('not the output of ss');
  return lines.flatMap((line) => {
    const fields = line.trim().split(/\s+/);
    const peer = /^\[?([^\]]*?)\]?:(\d+)$/.exec(fields[4] ?? '');
    if (!peer) return [];
    return [...line.matchAll(/pid=(\d+)/g)].map((match) => ({
      pid: Number(match[1]),
      remote: peer[1] ?? '',
      port: Number(peer[2]),
    }));
  });
}

/** Whether an address is this machine talking to itself. */
export function isLocal(address: string): boolean {
  const bare = address.replace(/^::ffff:/i, '');
  return bare === '::1' || (isIPv4(bare) && bare.startsWith('127.'));
}

/** The processes `roots`, and every process started by one of them, however far down. */
export function processTree(
  processes: readonly ProcessInfo[],
  roots: readonly number[],
): Set<number> {
  const tree = new Set(roots);
  let grew = true;
  while (grew) {
    grew = false;
    for (const { pid, parent } of processes) {
      if (!tree.has(pid) && tree.has(parent)) {
        tree.add(pid);
        grew = true;
      }
    }
  }
  return tree;
}

/**
 * Every parent a process was ever seen with. A process whose parent ends is handed to another one
 * (on Linux, to process 1), and it must not leave the tree for that: its connections still count.
 */
export function processHistory(): {
  add(processes: readonly ProcessInfo[]): void;
  all(): ProcessInfo[];
  command(pid: number): string | undefined;
} {
  const links = new Map<string, ProcessInfo>();
  const commands = new Map<number, string>();
  return {
    add: (processes) => {
      for (const found of processes) {
        links.set(`${String(found.pid)} ${String(found.parent)}`, found);
        commands.set(found.pid, found.command);
      }
    },
    all: () => [...links.values()],
    command: (pid) => commands.get(pid),
  };
}

/**
 * Does `again` until `seen`, at most `tries` times; returns how many times it did. A process that
 * starts and ends between two samples is missed, so whatever starts it is done once more.
 */
export async function repeatUntilSeen(
  seen: () => boolean,
  again: () => Promise<unknown>,
  tries = 10,
): Promise<number> {
  let repeats = 0;
  while (repeats < tries && !seen()) {
    await again();
    repeats += 1;
  }
  return repeats;
}

export const connectionsOf = (
  connections: readonly Connection[],
  processes: ReadonlySet<number>,
): Connection[] => connections.filter((connection) => processes.has(connection.pid));

const NET_TCP_ROWS =
  '@(Get-NetTCPConnection | Select-Object RemoteAddress,RemotePort,State,OwningProcess)';
const NET_TCP = `ConvertTo-Json -Compress ${NET_TCP_ROWS}`;

export interface Sample {
  connections: Connection[];
  processes: ProcessInfo[];
}

/** One line of the Windows sampler: the connections and the processes of the same moment. */
export function parseSample(line: string): Sample {
  const { c, p } = JSON.parse(line) as { c: unknown; p: unknown };
  if (c === undefined || p === undefined) throw new Error('not a sample');
  return {
    connections: parseNetTcp(JSON.stringify(c)),
    processes: parseCim(JSON.stringify(p)),
  };
}

const run = async (command: string, args: string[]): Promise<string> => {
  const { stdout } = await promisify(execFile)(command, args, {
    maxBuffer: 64 * 1024 * 1024,
    windowsHide: true,
  });
  return stdout;
};

export async function readConnections(
  platform: NodeJS.Platform = process.platform,
  read: (command: string, args: string[]) => Promise<string> = run,
): Promise<Connection[]> {
  try {
    return platform === 'win32'
      ? parseNetTcp(
          await read('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', NET_TCP]),
        )
      : parseSs(await read('ss', ['-tnp']));
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    throw new Error(`The connection list could not be read: ${why}`);
  }
}

/**
 * Calls `sample` with the connections and processes of this machine over and over, as fast as the
 * system answers, until the returned function is called. That function rejects if they could ever
 * not be read.
 */
export function watchSystem(
  sample: (found: Sample) => void,
  platform: NodeJS.Platform = process.platform,
): () => Promise<void> {
  const state: { stopped: boolean; failure?: Error } = { stopped: false };
  const fail = (why: string): void => {
    if (!state.stopped)
      state.failure ??= new Error(`The connection list could not be read: ${why}`);
  };

  if (platform !== 'win32') {
    const done = (async () => {
      while (!state.stopped) {
        try {
          const [connections, processes] = await Promise.all([
            readConnections(platform),
            readProcesses(platform),
          ]);
          sample({ connections, processes });
        } catch (error) {
          state.failure ??= error instanceof Error ? error : new Error(String(error));
          return;
        }
        await sleep(50);
      }
    })();
    return async () => {
      state.stopped = true;
      await done;
      if (state.failure) throw state.failure;
    };
  }

  // Starting PowerShell takes far longer than the questions, so one is left running and asked often.
  const script = `while ($true) { ConvertTo-Json -Compress @{ c = ${NET_TCP_ROWS}; p = ${CIM_PROCESSES} }; Start-Sleep -Milliseconds 50 }`;
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    stdio: ['ignore', 'pipe', 'ignore'],
    windowsHide: true,
  });
  createInterface({ input: child.stdout }).on('line', (line) => {
    try {
      sample(parseSample(line));
    } catch (error) {
      fail(error instanceof Error ? error.message : String(error));
    }
  });
  child.on('error', (error) => {
    fail(error.message);
  });
  child.on('exit', (code) => {
    fail(`the sampler stopped with ${String(code)}`);
  });
  return () => {
    state.stopped = true;
    child.kill();
    return state.failure ? Promise.reject(state.failure) : Promise.resolve();
  };
}
