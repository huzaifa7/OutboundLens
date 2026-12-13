/** The processes running on this machine, for the checks of what the extension leaves behind. */
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';

export interface ProcessInfo {
  readonly pid: number;
  readonly parent: number;
  /** The whole command line, as far as the system gives it. */
  readonly command: string;
}

export function parsePs(listing: string): ProcessInfo[] {
  return listing.split('\n').flatMap((line) => {
    const match = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line);
    return match
      ? [{ pid: Number(match[1]), parent: Number(match[2]), command: match[3] ?? '' }]
      : [];
  });
}

export function parseCim(json: string): ProcessInfo[] {
  const rows = JSON.parse(json) as {
    ProcessId: number;
    ParentProcessId: number;
    CommandLine: string | null;
    Name: string;
  }[];
  return rows.map((row) => ({
    pid: row.ProcessId,
    parent: row.ParentProcessId,
    command: row.CommandLine ?? row.Name,
  }));
}

/** The PowerShell expression that gives the processes `parseCim` reads. */
export const CIM_PROCESSES =
  '@(Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,CommandLine)';

const CIM_QUERY = `ConvertTo-Json -Compress ${CIM_PROCESSES}`;

const listing = (platform: NodeJS.Platform): [string, string[]] =>
  platform === 'win32'
    ? ['powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', CIM_QUERY]]
    : ['ps', ['-eo', 'pid=,ppid=,args=']];

const OPTIONS = { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true } as const;

export function listProcesses(platform: NodeJS.Platform = process.platform): ProcessInfo[] {
  const output = execFileSync(...listing(platform), OPTIONS);
  return platform === 'win32' ? parseCim(output) : parsePs(output);
}

/** As `listProcesses`, without holding up this process while the system answers. */
export async function readProcesses(
  platform: NodeJS.Platform = process.platform,
): Promise<ProcessInfo[]> {
  const { stdout } = await promisify(execFile)(...listing(platform), OPTIONS);
  return platform === 'win32' ? parseCim(stdout) : parsePs(stdout);
}
