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

/**
 * Owns the scan state (data-model.md ScanState) and the last result. Both are held in memory only:
 * nothing about a scan is written to editor or Webview storage (FR-016).
 */
export class ScanController {
  private readonly deps: ScanControllerDeps;
  private readonly listeners = new Set<ScanListener>();
  private current: ScanStatusPayload = { state: 'idle' };
  private findings: ConfigurationFinding[] = [];
  private sourceFindings: SourceFinding[] = [];
  private attribution = noAttribution();
  private diagnostics: Diagnostic[] = [];
  private folderNames: string[] = [];
  /** Where each scanned folder is, to open a file a result points at. Never leaves the host. */
  private folderPaths: string[] = [];
  private running: { done: Promise<void>; abort: AbortController } | undefined;

  constructor(deps: ScanControllerDeps) {
    this.deps = deps;
  }

  status(): ScanStatusPayload {
    return this.current;
  }

  /** Everything held, as a message that replaces what the Webview shows. */
  results(): ScanResultsPayload {
    return {
      reset: true,
      findings: [...this.findings],
      sourceFindings: [...this.sourceFindings],
      applications: [...this.attribution.applications],
      reviewProjects: [...this.attribution.reviewProjects],
      dependencies: [...this.attribution.dependencies],
      attributions: [...this.attribution.attributions],
      unassigned: [...this.attribution.unassigned],
      diagnostics: [...this.diagnostics],
      folderNames: [...this.folderNames],
    };
  }

  /** A held source reference and the folder it was found in. */
  sourceFinding(
    workspaceFolder: number,
    findingId: string,
  ): { finding: SourceFinding; folderPath: string } | undefined {
    const finding = this.sourceFindings.find(
      (f) => f.workspaceFolder === workspaceFolder && f.id === findingId,
    );
    const folderPath = this.folderPaths[workspaceFolder];
    return finding && folderPath !== undefined ? { finding, folderPath } : undefined;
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
      this.publishStatus(this.current);
      return this.running.done;
    }
    const folders = this.deps.workspaceFolders().slice(0, MAX_FOLDERS);
    this.findings = [];
    this.sourceFindings = [];
    this.attribution = noAttribution();
    this.diagnostics = [];
    this.folderNames = folders.map((f) => f.name);
    this.folderPaths = folders.map((f) => f.path);
    if (folders.length === 0) {
      this.publishStatus({ state: 'no_workspace' });
      this.publishResults(this.results());
      return Promise.resolve();
    }

    const abort = new AbortController();
    this.publishStatus({ state: 'running' });
    this.publishResults(this.results());
    const done = this.run([...this.folderPaths], abort.signal);
    this.running = { done, abort };
    return done;
  }

  /** Stops the running scan, if any. What it has found so far is kept. */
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

    this.running = undefined;
    notification?.close();
    switch (outcome.kind) {
      case 'completed':
        this.publishStatus({ state: outcome.summary.state, summary: outcome.summary });
        break;
      case 'cancelled':
        this.publishStatus({ state: 'cancelled' });
        break;
      case 'failed':
        this.publishStatus({ state: 'failed', diagnostic: outcome.diagnostic });
        this.deps.onDiagnostic?.(outcome.diagnostic);
        break;
    }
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
    this.findings.push(...findings);
    this.sourceFindings.push(...sourceFindings);
    this.attribution.applications.push(...added.applications);
    this.attribution.reviewProjects.push(...added.reviewProjects);
    this.attribution.dependencies.push(...added.dependencies);
    this.attribution.attributions.push(...added.attributions);
    this.attribution.unassigned.push(...added.unassigned);
    this.diagnostics.push(...diagnostics);
    this.publishResults({
      reset: false,
      findings,
      sourceFindings,
      ...added,
      diagnostics,
      folderNames: [...this.folderNames],
    });
  }

  private publishStatus(payload: ScanStatusPayload): void {
    this.current = payload;
    for (const listener of this.listeners) listener.status(payload);
  }

  private publishResults(payload: ScanResultsPayload): void {
    for (const listener of this.listeners) listener.results(payload);
  }
}
