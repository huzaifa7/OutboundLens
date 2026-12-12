import type {
  Application,
  Attribution,
  ConfigurationFinding,
  Diagnostic,
  ExternalDependency,
  ReviewProject,
  ScanBatch,
  ScanProgress,
  ScanResultsPayload,
  ScanStatusPayload,
  SourceFinding,
  Unassigned,
} from '@outboundlens/contracts';
import type { ScanHandlers, ScanOutcome } from '../analyzer/analyzer-client.ts';
import { analyzerDiagnostic } from '../analyzer/diagnostics.ts';
import type { Logger } from '../logging/logger.ts';
import { FileFingerprints, type FileFingerprint } from './file-fingerprints.ts';

/** The most folders one scan request can carry (analyzer-request.schema.json). */
const MAX_FOLDERS = 50;

export interface ScanFolder {
  name: string;
  /** Absolute path. Sent to the analyzer only: never to the Webview or the log. */
  path: string;
}

/** Progress shown outside the panel while a scan runs. */
export interface ScanNotification {
  report(progress: ScanProgress): void;
  close(): void;
}

export interface ScanControllerDeps {
  analyzer: {
    scan(folderPaths: string[], handlers: ScanHandlers, signal: AbortSignal): Promise<ScanOutcome>;
  };
  workspaceFolders: () => readonly ScanFolder[];
  logger: Logger;
  /** Shows a failed scan to the user. */
  onDiagnostic?: (diagnostic: Diagnostic) => void;
  /** Opens the progress notification; `cancel` is its Cancel button. */
  showProgress?: (cancel: () => void) => ScanNotification;
  /** Where one scan's file fingerprints are collected; replaced in tests. */
  fingerprints?: (startedAt: number) => Pick<FileFingerprints, 'add' | 'of'>;
  /** The clock; replaced in tests. */
  now?: () => Date;
}

/** A held finding, with what is needed to open its files. None of it goes to the Webview. */
export interface HeldFinding {
  finding: ConfigurationFinding | SourceFinding;
  folderPath: string;
  /** The fingerprint taken of one of the finding's files when it was scanned. */
  fingerprint(filePath: string): Promise<FileFingerprint | undefined>;
}

export interface ScanListener {
  status(payload: ScanStatusPayload): void;
  results(payload: ScanResultsPayload): void;
}

/** What attribution says about the findings. */
interface AttributionRecords {
  applications: Application[];
  reviewProjects: ReviewProject[];
  dependencies: ExternalDependency[];
  attributions: Attribution[];
  unassigned: Unassigned[];
}

const noAttribution = (): AttributionRecords => ({
  applications: [],
  reviewProjects: [],
  dependencies: [],
  attributions: [],
  unassigned: [],
});

/** The results of one scan. */
interface Results {
  findings: ConfigurationFinding[];
  sourceFindings: SourceFinding[];
  attribution: AttributionRecords;
  diagnostics: Diagnostic[];
  folderNames: string[];
  /** Where each scanned folder is, to open a file a result points at. Never leaves the host. */
  folderPaths: string[];
  /** How the files of the evidence were when they were scanned. Never leaves the host. */
  fingerprints: Pick<FileFingerprints, 'add' | 'of'>;
}

const noResults = (
  folders: readonly ScanFolder[],
  fingerprints: Results['fingerprints'],
): Results => ({
  fingerprints,
  findings: [],
  sourceFindings: [],
  attribution: noAttribution(),
  diagnostics: [],
  folderNames: folders.map((f) => f.name),
  folderPaths: folders.map((f) => f.path),
});

/**
 * Owns the scan state (data-model.md ScanState) and the last result. Both are held in memory only:
 * nothing about a scan is written to editor or Webview storage (FR-016).
 *
 * Results that can be drawn as a graph are not taken away by a new scan: what it finds is collected
 * aside and replaces them only when it finishes (F5 data model, "Held results").
 */
export class ScanController {
  private readonly deps: ScanControllerDeps;
  private readonly listeners = new Set<ScanListener>();
  private current: ScanStatusPayload = { state: 'idle' };
  /** The status as the scan reported it, before the age and the mark are added to it. */
  private base: ScanStatusPayload = { state: 'idle' };
  /** When the held results were produced (data-model.md Results age). Absent when there are none. */
  private resultsAt: string | undefined;
  /** The workspace is known to have changed since the held results were produced. */
  private outOfDate = false;
  /** A relevant change was reported while the running scan was reading files. */
  private changedDuringScan = false;
  /** Every file and folder path the held results point at, per workspace folder, lower-cased. Built when asked. */
  private paths: Set<string>[] | undefined;
  /** What the Webview shows. */
  private held: Results;
  /** What the running scan has found, while earlier results are still held. */
  private incoming: Results | undefined;
  /** The held results are older than the latest scan. */
  private earlier = false;
  private running: { done: Promise<void>; abort: AbortController } | undefined;

  constructor(deps: ScanControllerDeps) {
    this.deps = deps;
    this.held = this.noResults([]);
  }

  /** Empty results for a scan of these folders that starts now. */
  private noResults(folders: readonly ScanFolder[]): Results {
    const startedAt = Date.now();
    return noResults(
      folders,
      this.deps.fingerprints?.(startedAt) ?? new FileFingerprints(startedAt),
    );
  }

  status(): ScanStatusPayload {
    return this.current;
  }

  /** Everything held, as a message that replaces what the Webview shows. */
  results(): ScanResultsPayload {
    const { findings, sourceFindings, attribution, diagnostics, folderNames } = this.held;
    return {
      reset: true,
      findings: [...findings],
      sourceFindings: [...sourceFindings],
      applications: [...attribution.applications],
      reviewProjects: [...attribution.reviewProjects],
      dependencies: [...attribution.dependencies],
      attributions: [...attribution.attributions],
      unassigned: [...attribution.unassigned],
      diagnostics: [...diagnostics],
      folderNames: [...folderNames],
    };
  }

  /** A held configuration or source finding and the folder it was found in. */
  finding(workspaceFolder: number, findingId: string): HeldFinding | undefined {
    const { findings, sourceFindings, folderPaths, fingerprints } = this.held;
    const named = (f: ConfigurationFinding | SourceFinding): boolean =>
      f.workspaceFolder === workspaceFolder && f.id === findingId;
    const finding = sourceFindings.find(named) ?? findings.find(named);
    const folderPath = folderPaths[workspaceFolder];
    if (!finding || folderPath === undefined) return undefined;
    return {
      finding,
      folderPath,
      fingerprint: (filePath) => fingerprints.of(workspaceFolder, filePath),
    };
  }

  subscribe(listener: ScanListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Scans all workspace folders; resolves when the scan ends. While one runs, joins it. */
  start(): Promise<void> {
    if (this.running) {
      this.publishStatus(this.base);
      return this.running.done;
    }
    const folders = this.deps.workspaceFolders().slice(0, MAX_FOLDERS);
    if (folders.length === 0) {
      this.held = this.noResults([]);
      this.paths = undefined;
      this.earlier = false;
      this.resultsAt = undefined;
      this.outOfDate = false;
      this.publishStatus({ state: 'no_workspace' });
      this.publishResults(this.results());
      return Promise.resolve();
    }

    const { applications, dependencies } = this.held.attribution;
    this.earlier = applications.length + dependencies.length > 0;
    this.incoming = this.earlier ? this.noResults(folders) : undefined;
    if (!this.earlier) {
      this.held = this.noResults(folders);
      this.paths = undefined;
      this.resultsAt = undefined;
      this.outOfDate = false;
    }
    this.changedDuringScan = false;

    const abort = new AbortController();
    this.publishStatus({ state: 'running' });
    if (!this.earlier) this.publishResults(this.results());
    const done = this.run(
      folders.map((f) => f.path),
      abort.signal,
    );
    this.running = { done, abort };
    return done;
  }

  /**
   * Whether the held results point at this file, or at anything inside this folder, given as a path
   * inside the workspace folder. It is how a deleted or moved folder is told from one that no result
   * depends on, once it is gone and cannot be looked at. Nothing leaves the host.
   */
  resultsUse(workspaceFolder: number, relativePath: string): boolean {
    this.paths ??= this.indexPaths();
    const key = relativePath.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase();
    return this.paths[workspaceFolder]?.has(key) ?? false;
  }

  private indexPaths(): Set<string>[] {
    const index: Set<string>[] = [];
    const add = (workspaceFolder: number, path: string | undefined): void => {
      if (path === undefined) return;
      const set = (index[workspaceFolder] ??= new Set());
      const parts = path.replaceAll('\\', '/').split('/');
      for (let end = 1; end <= parts.length; end++)
        set.add(parts.slice(0, end).join('/').toLowerCase());
    };
    const { findings, sourceFindings, attribution } = this.held;
    for (const finding of findings) add(finding.workspaceFolder, finding.location.filePath);
    for (const finding of sourceFindings) {
      add(finding.workspaceFolder, finding.location.filePath);
      add(finding.workspaceFolder, finding.declaredAt?.filePath);
    }
    for (const application of attribution.applications) {
      add(application.workspaceFolder, application.projectPath);
    }
    for (const project of attribution.reviewProjects)
      add(project.workspaceFolder, project.projectPath);
    return index;
  }

  /**
   * Notes that the workspace has changed in a way that could alter a scan (research R4). The results
   * are not touched and no scan starts: the status only gains the mark, once, and a scan that replaces
   * the results clears it. A change while a scan reads files also marks that scan's results, because
   * the file may have changed after it was read.
   */
  markOutOfDate(): void {
    if (this.running) this.changedDuringScan = true;
    if (this.resultsAt === undefined || this.outOfDate) return;
    this.outOfDate = true;
    this.publishStatus(this.base);
  }

  /**
   * Stops the running scan, if any. What it has found so far is kept, unless earlier results are
   * still held.
   */
  cancel(): void {
    this.running?.abort.abort();
  }

  private async run(paths: string[], signal: AbortSignal): Promise<void> {
    const notification = this.deps.showProgress?.(() => {
      this.cancel();
    });
    let outcome: ScanOutcome;
    try {
      outcome = await this.deps.analyzer.scan(
        paths,
        {
          progress: (progress) => {
            notification?.report(progress);
            this.publishStatus({ state: 'running', progress });
          },
          batch: (batch) => {
            this.hold(batch);
          },
        },
        signal,
      );
    } catch (error) {
      this.deps.logger.error('scan.unexpected_error', {
        errorType: error instanceof Error ? error.name : typeof error,
      });
      outcome = { kind: 'failed', diagnostic: analyzerDiagnostic('analyzer.exit_nonzero') };
    }

    this.paths = undefined;
    this.running = undefined;
    notification?.close();
    const incoming = this.incoming;
    this.incoming = undefined;
    const changed = this.changedDuringScan;
    this.changedDuringScan = false;
    switch (outcome.kind) {
      case 'completed':
        this.resultsAt = this.stamp();
        this.outOfDate = changed;
        if (incoming) {
          this.held = incoming;
          this.earlier = false;
          // Before the status, so the Webview never takes the old results for the new ones.
          this.publishResults(this.results());
        }
        this.publishStatus({ state: outcome.summary.state, summary: outcome.summary });
        break;
      case 'cancelled':
        this.keepWhatWasFound(changed);
        this.publishStatus({ state: 'cancelled' });
        break;
      case 'failed':
        this.keepWhatWasFound(changed);
        this.publishStatus({ state: 'failed', diagnostic: outcome.diagnostic });
        this.deps.onDiagnostic?.(outcome.diagnostic);
        break;
    }
  }

  /**
   * A scan that did not finish leaves earlier results as they were, with their time. With none, what
   * it had found is shown, and is dated now.
   */
  private keepWhatWasFound(changed: boolean): void {
    if (!this.earlier && this.resultsAt === undefined && this.hasResults()) {
      this.resultsAt = this.stamp();
    }
    if (changed && this.resultsAt !== undefined) this.outOfDate = true;
  }

  private hasResults(): boolean {
    const { findings, sourceFindings, attribution, diagnostics } = this.held;
    return (
      findings.length +
        sourceFindings.length +
        attribution.applications.length +
        attribution.dependencies.length +
        diagnostics.length >
      0
    );
  }

  /** The time as the contract states it: ISO 8601, UTC, to the second. */
  private stamp(): string {
    return this.now()
      .toISOString()
      .replace(/\.\d{3}Z$/, 'Z');
  }

  private now(): Date {
    return (this.deps.now ?? (() => new Date()))();
  }

  /** Keeps what a batch brings and passes it on. */
  private hold(batch: ScanBatch): void {
    const { findings, sourceFindings = [], diagnostics } = batch;
    const added: AttributionRecords = {
      applications: batch.applications ?? [],
      reviewProjects: batch.reviewProjects ?? [],
      dependencies: batch.dependencies ?? [],
      attributions: batch.attributions ?? [],
      unassigned: batch.unassigned ?? [],
    };
    const target = this.incoming ?? this.held;
    if (!this.incoming) this.paths = undefined;
    this.fingerprint(target, [...findings, ...sourceFindings]);
    target.findings.push(...findings);
    target.sourceFindings.push(...sourceFindings);
    target.attribution.applications.push(...added.applications);
    target.attribution.reviewProjects.push(...added.reviewProjects);
    target.attribution.dependencies.push(...added.dependencies);
    target.attribution.attributions.push(...added.attributions);
    target.attribution.unassigned.push(...added.unassigned);
    target.diagnostics.push(...diagnostics);
    if (this.incoming) return;
    this.publishResults({
      reset: false,
      findings,
      sourceFindings,
      ...added,
      diagnostics,
      folderNames: [...target.folderNames],
    });
  }

  /** Notes how each file with evidence is now, as close to when it was read as can be. */
  private fingerprint(target: Results, findings: (ConfigurationFinding | SourceFinding)[]): void {
    for (const finding of findings) {
      const folderPath = target.folderPaths[finding.workspaceFolder];
      if (folderPath === undefined) continue;
      const add = (filePath: string): void => {
        target.fingerprints.add(folderPath, finding.workspaceFolder, filePath);
      };
      add(finding.location.filePath);
      const declaredAt = 'patternId' in finding ? finding.declaredAt : undefined;
      if (declaredAt) add(declaredAt.filePath);
    }
  }

  private publishStatus(payload: ScanStatusPayload): void {
    this.base = payload;
    this.current = {
      ...payload,
      ...(this.resultsAt === undefined || payload.state === 'no_workspace'
        ? {}
        : { resultsAt: this.resultsAt }),
      ...(this.outOfDate && this.resultsAt !== undefined ? { outOfDate: true as const } : {}),
      ...(this.earlier ? { showingEarlierResults: true as const } : {}),
    };
    for (const listener of this.listeners) listener.status(this.current);
  }

  private publishResults(payload: ScanResultsPayload): void {
    for (const listener of this.listeners) listener.results(payload);
  }
}
