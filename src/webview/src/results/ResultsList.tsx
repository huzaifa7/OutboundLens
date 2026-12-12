import { useId, useMemo } from 'react';
import type { Diagnostic, ReviewProject } from '@outboundlens/contracts';
import { ApplicationsView, ReviewProjects } from './ApplicationsView.tsx';
import { RESET_TEXT } from '../graph/FilterBar.tsx';
import {
  filterOrganised,
  isActive,
  NO_FILTERS,
  type FilterState,
  type SearchIndex,
  type Shown,
} from '../graph/filters.ts';
import { DependencyList, type OpenSource } from './DependencyEntry.tsx';
import { organise, type DependencyItem, type Results } from './organise.ts';

/** A list of dependencies that no application has; not shown when empty. */
function Section({
  title,
  entry,
  items,
  folderNames,
  onOpen,
}: {
  title: string;
  /** Lets the panel put focus on the section's heading. */
  entry?: string;
  items: DependencyItem[];
  folderNames: string[];
  onOpen: OpenSource;
}) {
  const headingId = useId();
  if (items.length === 0) return null;
  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId} data-node-id={entry} tabIndex={entry === undefined ? undefined : -1}>
        {title} ({items.length})
      </h2>
      <DependencyList items={items} folderNames={folderNames} onOpen={onOpen} />
    </section>
  );
}

const SEVERITY_TEXT: Record<Diagnostic['severity'], string> = {
  error: 'Error',
  warning: 'Warning',
  info: 'Information',
};

function Problem({
  diagnostic,
  folderName,
}: {
  diagnostic: Diagnostic;
  folderName: string | undefined;
}) {
  const { location } = diagnostic;
  const place =
    location &&
    (location.line === undefined
      ? location.filePath
      : `${location.filePath}:${String(location.line)}`);
  return (
    <li className="finding">
      <div className="finding-heading">
        <span className="tag">{SEVERITY_TEXT[diagnostic.severity]}</span>
        <span>{diagnostic.message}</span>
      </div>
      {(place !== undefined || folderName !== undefined) && (
        <div className="finding-source">
          {folderName !== undefined && place !== undefined ? `${folderName} › ` : folderName}
          {place}
        </div>
      )}
    </li>
  );
}

function Problems({
  diagnostics,
  folderNames,
}: {
  diagnostics: Diagnostic[];
  folderNames: string[];
}) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId} data-node-id="problems" tabIndex={-1}>
        Problems ({diagnostics.length})
      </h2>
      <ul className="findings">
        {diagnostics.map((diagnostic, index) => (
          <Problem
            // Diagnostics have no id, and the list only ever grows or is replaced.
            key={index}
            diagnostic={diagnostic}
            folderName={
              folderNames.length > 1 && diagnostic.workspaceFolder !== undefined
                ? folderNames[diagnostic.workspaceFolder]
                : undefined
            }
          />
        ))}
      </ul>
    </section>
  );
}

/**
 * The results of a scan (contracts/webview-application-view.md). Everything from the repository is
 * rendered as React text nodes.
 */
export function ResultsList({
  finished,
  results,
  reviewProjects,
  diagnostics,
  folderNames,
  onOpenSource,
  filters = NO_FILTERS,
  shown,
  searchIndex,
  onReset,
}: {
  /** A scan has run to its end, so finding no application is worth saying. */
  finished: boolean;
  results: Results;
  reviewProjects: ReviewProject[];
  diagnostics: Diagnostic[];
  folderNames: string[];
  onOpenSource: OpenSource;
  /** The search and filters, which leave out what does not match (FR-015). */
  filters?: FilterState;
  shown?: Shown | undefined;
  searchIndex?: SearchIndex | undefined;
  onReset?: () => void;
}) {
  const { applications, dependencies, attributions, unassigned, findings, sourceFindings } =
    results;
  const everything = useMemo(
    () =>
      organise({
        applications,
        dependencies,
        attributions,
        unassigned,
        findings,
        sourceFindings,
      }),
    [applications, dependencies, attributions, unassigned, findings, sourceFindings],
  );
  const organised = useMemo(
    () => (shown ? filterOrganised(everything, filters, shown, searchIndex) : everything),
    [everything, filters, shown, searchIndex],
  );
  const nothing =
    shown !== undefined &&
    isActive(filters) &&
    shown.total + everything.notYetOrganised.length > 0 &&
    shown.shown === 0 &&
    organised.notYetOrganised.length === 0;
  const found =
    findings.length + sourceFindings.length + reviewProjects.length + diagnostics.length > 0;
  const showApplications = finished || applications.length > 0;
  if (!found && !showApplications) return null;
  const shared = { folderNames, onOpen: onOpenSource };
  return (
    <>
      {nothing && (
        <div role="status" className="graph-state">
          <p>No dependencies match.</p>
          <button type="button" onClick={onReset}>
            {RESET_TEXT}
          </button>
        </div>
      )}
      {showApplications && <ApplicationsView applications={organised.applications} {...shared} />}
      <Section title="Shared" items={organised.shared} {...shared} />
      <Section title="Unattributed" items={organised.unattributed} {...shared} />
      <ReviewProjects projects={reviewProjects} folderNames={folderNames} />
      <Section
        title="Not yet organised"
        entry="ungrouped"
        items={organised.notYetOrganised}
        {...shared}
      />
      {found && <Problems diagnostics={diagnostics} folderNames={folderNames} />}
    </>
  );
}
