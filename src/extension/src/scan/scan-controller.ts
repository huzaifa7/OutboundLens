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

/** The results of one scan. */
interface Results {
  findings: ConfigurationFinding[];
  sourceFindings: SourceFinding[];
  attribution: AttributionRecords;
  diagnostics: Diagnostic[];
  folderNames: string[];
  /** Where each scanned folder is, to open a file a result points at. Never leaves the host. */
  folderPaths: string[];
}

const noResults = (folders: readonly ScanFolder[]): Results => ({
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
  /** What the Webview shows. */
  private held = noResults([]);
  /** What the running scan has found, while earlier results are still held. */
  private incoming: Results | undefined;
  /** The held results are older than the latest scan. */
  private earlier = false;
  private running: { done: Promise<void>; abort: AbortController } | undefined;

  constructor(deps: ScanControllerDeps) {
    this.deps = deps;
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

  /** A held source reference and the folder it was found in. */
  sourceFinding(
    workspaceFolder: number,
    findingId: string,
  ): { finding: SourceFinding; folderPath: string } | undefined {
    const finding = this.held.sourceFindings.find(
      (f) => f.workspaceFolder === workspaceFolder && f.id === findingId,
    );
    const folderPath = this.held.folderPaths[workspaceFolder];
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
    if (folders.length === 0) {
      this.held = noResults([]);
      this.earlier = false;
      this.publishStatus({ state: 'no_workspace' });
      this.publishResults(this.results());
      return Promise.resolve();
    }

    const { applications, dependencies } = this.held.attribution;
    this.earlier = applications.length + dependencies.length > 0;
    this.incoming = this.earlier ? noResults(folders) : undefined;
    if (!this.earlier) this.held = noResults(folders);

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

    this.running = undefined;
    notification?.close();
    const incoming = this.incoming;
    this.incoming = undefined;
    switch (outcome.kind) {
      case 'completed':
        if (incoming) {
          this.held = incoming;
          this.earlier = false;
          // Before the status, so the Webview never takes the old results for the new ones.
          this.publishResults(this.results());
        }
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
    const target = this.incoming ?? this.held;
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

  private publishStatus(payload: ScanStatusPayload): void {
    this.current = this.earlier ? { ...payload, showingEarlierResults: true } : payload;
    for (const listener of this.listeners) listener.status(this.current);
  }

  private publishResults(payload: ScanResultsPayload): void {
    for (const listener of this.listeners) listener.results(payload);
  }
}
