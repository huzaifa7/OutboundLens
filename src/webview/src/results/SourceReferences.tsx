import { useId, useMemo } from 'react';
import type { OpenSourcePayload, SourceFinding } from '@outboundlens/contracts';
import { groupSources, type SourceReferenceGroup } from './group-source.ts';
import { STATUS_TEXT } from './text.ts';

const CATEGORY_TEXT: Record<SourceFinding['category'], string> = {
  'http-api': 'HTTP API',
  database: 'Database',
  messaging: 'Messaging',
  cache: 'Cache',
  storage: 'Storage',
  other: 'Unknown',
};

type Reference = NonNullable<SourceFinding['reference']>;

/** Asks the host to show a reference's code. Only ids are sent; the host knows where they are. */
export type OpenSource = (request: OpenSourcePayload) => void;

/** Where an unresolved destination comes from, with the name only when the analyzer gave one. */
function referenceText({ type, name }: Reference): string {
  if (type === 'expression') return 'a value set elsewhere in the code';
  const kind = type === 'configuration_key' ? 'configuration key' : 'environment variable';
  return name === undefined ? kind : `${kind} ${name}`;
}

function Occurrence({
  finding,
  folderName,
  onOpen,
}: {
  finding: SourceFinding;
  folderName: string | undefined;
  onOpen: OpenSource;
}) {
  const { filePath, line } = finding.location;
  const member = [finding.containingType, finding.containingMember].filter(Boolean).join('.');
  const use = [`${filePath}:${String(line)}`, member, finding.api].filter(Boolean).join(' · ');
  const open = (target: OpenSourcePayload['target']): void => {
    onOpen({ workspaceFolder: finding.workspaceFolder, findingId: finding.id, target });
  };
  return (
    <li className="source-actions">
      <button
        type="button"
        className="link-button"
        onClick={() => {
          open('use');
        }}
      >
        {folderName === undefined ? use : `${folderName} › ${use}`}
      </button>
      {finding.declaredAt && (
        <button
          type="button"
          className="link-button"
          onClick={() => {
            open('declaration');
          }}
        >
          {`Declared at ${finding.declaredAt.filePath}:${String(finding.declaredAt.line)}`}
        </button>
      )}
    </li>
  );
}

function Group({
  group,
  folderNames,
  onOpen,
}: {
  group: SourceReferenceGroup;
  folderNames: string[];
  onOpen: OpenSource;
}) {
  const count = group.occurrences.length;
  return (
    <li className="finding">
      <details open={count === 1}>
        <summary>
          <span className="finding-heading">
            <span className="finding-label">{group.label}</span>
            <span className="tag">{CATEGORY_TEXT[group.category]}</span>
            <span className="tag">{STATUS_TEXT[group.status]}</span>
            {group.isLocal && <span className="tag">Local</span>}
            {group.isGitIgnored && <span className="tag">Git-ignored</span>}
            <span className="finding-source">
              {count === 1 ? '1 occurrence' : `${String(count)} occurrences`}
            </span>
          </span>
          {group.maskedValue !== '' && <code className="finding-value">{group.maskedValue}</code>}
          {group.reference && (
            <span className="finding-source">Refers to: {referenceText(group.reference)}</span>
          )}
        </summary>
        <ul className="occurrences">
          {group.occurrences.map((finding) => (
            <Occurrence
              key={`${String(finding.workspaceFolder)}:${finding.id}`}
              finding={finding}
              folderName={folderNames.length > 1 ? folderNames[finding.workspaceFolder] : undefined}
              onOpen={onOpen}
            />
          ))}
        </ul>
      </details>
    </li>
  );
}

/**
 * The references found in source code (contracts/webview-source-messages.md, View). Everything from
 * the repository is rendered as React text nodes.
 */
export function SourceReferences({
  findings,
  folderNames,
  onOpen,
}: {
  findings: SourceFinding[];
  folderNames: string[];
  onOpen: OpenSource;
}) {
  const headingId = useId();
  const groups = useMemo(() => groupSources(findings), [findings]);
  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId}>Source references ({groups.length})</h2>
      <p className="subtitle">
        References found in source code. They do not show that the code runs.
      </p>
      <ul className="findings">
        {groups.map((group) => (
          <Group key={group.key} group={group} folderNames={folderNames} onOpen={onOpen} />
        ))}
      </ul>
    </section>
  );
}
