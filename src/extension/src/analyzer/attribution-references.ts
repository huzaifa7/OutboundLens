import type { ScanBatch } from '@outboundlens/contracts';

/**
 * Follows a scan's batches and checks that no attribution record refers to something the analyzer has
 * not sent (analyzer-attribution-protocol.md, References).
 */
export class AttributionReferences {
  private readonly findings = new Set<string>();
  private readonly applications = new Set<string>();
  private readonly dependencies = new Set<string>();
  private applicationsSent = 0;

  /** The applications received so far. */
  get applicationCount(): number {
    return this.applicationsSent;
  }

  /** Records what a batch brings; false if it refers to anything unknown. */
  accept(batch: ScanBatch): boolean {
    for (const finding of batch.findings) this.findings.add(finding.id);
    for (const finding of batch.sourceFindings ?? []) this.findings.add(finding.id);
    for (const application of batch.applications ?? []) {
      this.applications.add(application.id);
      this.applicationsSent++;
    }
    for (const dependency of batch.dependencies ?? []) this.dependencies.add(dependency.id);

    const knownEvidence = (record: { dependencyId: string; findingIds: string[] }): boolean =>
      this.dependencies.has(record.dependencyId) &&
      record.findingIds.every((id) => this.findings.has(id));
    return (
      (batch.attributions ?? []).every(
        (a) => this.applications.has(a.applicationId) && knownEvidence(a),
      ) && (batch.unassigned ?? []).every(knownEvidence)
    );
  }
}
