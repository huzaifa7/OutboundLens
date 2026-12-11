import { useId } from 'react';
import type { ReviewProject } from '@outboundlens/contracts';
import { DependencyList, type OpenSource } from './DependencyEntry.tsx';
import type { Organised } from './organise.ts';
import { APPLICATION_KIND_TEXT, APPLICATION_RULE_TEXT, REVIEW_REASON_TEXT } from './reasons.ts';
import { MATCHED_NOTE } from './text.ts';

type Applications = Organised['applications'];

function ApplicationEntry({
  application,
  dependencies,
  folderNames,
  onOpen,
}: Applications[number] & { folderNames: string[]; onOpen: OpenSource }) {
  const folderName = folderNames.length > 1 ? folderNames[application.workspaceFolder] : undefined;
  const count = dependencies.length;
  return (
    <li className="finding">
      <details>
        <summary data-node-id={application.id}>
          <span className="finding-heading">
            <span className="finding-label">{application.name}</span>
            <span className="tag">{APPLICATION_KIND_TEXT[application.kind]}</span>
            <span className="finding-source">
              {count === 1 ? '1 dependency' : `${String(count)} dependencies`}
            </span>
          </span>
        </summary>
        <div className="finding-source">
          {folderName !== undefined && <span>{folderName} › </span>}
          <span>{application.projectPath}</span>
        </div>
        <div className="finding-source">{APPLICATION_RULE_TEXT[application.rule]}</div>
        {count === 0 ? (
          <p className="subtitle">No dependencies found.</p>
        ) : (
          <DependencyList items={dependencies} folderNames={folderNames} onOpen={onOpen} />
        )}
      </details>
    </li>
  );
}

/**
 * The applications of the workspace (contracts/webview-application-view.md). Everything from the
 * repository is rendered as React text nodes.
 */
export function ApplicationsView({
  applications,
  folderNames,
  onOpen,
}: {
  applications: Applications;
  folderNames: string[];
  onOpen: OpenSource;
}) {
  const headingId = useId();
  const anyMatched = applications.some(({ dependencies }) =>
    dependencies.some((d) => d.evidence.some((e) => e.matched)),
  );
  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId}>Applications ({applications.length})</h2>
      {applications.length === 0 ? (
        <p className="subtitle">No applications found.</p>
      ) : (
        <>
          <p className="subtitle">
            A dependency listed under an application was found in its files or libraries. This does
            not show that the application calls it.
          </p>
          {anyMatched && <p className="subtitle">{MATCHED_NOTE}</p>}
          <ul className="findings">
            {applications.map(({ application, dependencies }) => (
              <ApplicationEntry
                key={application.id}
                application={application}
                dependencies={dependencies}
                folderNames={folderNames}
                onOpen={onOpen}
              />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** The projects that could not be classified, each with the reason; not shown when there are none. */
export function ReviewProjects({
  projects,
  folderNames,
}: {
  projects: ReviewProject[];
  folderNames: string[];
}) {
  const headingId = useId();
  if (projects.length === 0) return null;
  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId}>Projects needing review ({projects.length})</h2>
      <ul className="findings">
        {projects.map((project) => (
          <li key={project.id} className="finding">
            <div className="finding-label">{project.name}</div>
            <div className="finding-source">
              {folderNames.length > 1 && <span>{folderNames[project.workspaceFolder]} › </span>}
              <span>{project.projectPath}</span>
            </div>
            <div className="finding-source">{REVIEW_REASON_TEXT[project.reason]}</div>
          </li>
        ))}
      </ul>
    </section>
  );
}
