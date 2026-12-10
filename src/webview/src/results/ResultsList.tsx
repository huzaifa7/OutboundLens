import { useId } from 'react';
import type { ConfigurationFinding, Diagnostic, SourceFinding } from '@outboundlens/contracts';
import { SourceReferences, type OpenSource } from './SourceReferences.tsx';
import { STATUS_TEXT } from './text.ts';

const KIND_TEXT: Record<ConfigurationFinding['kind'], string> = {
  web_address: 'Web address',
  connection_string: 'Connection string',
  service_uri: 'Service address',
  host_port: 'Host',
  broker_address: 'Message broker',
  storage_endpoint: 'Storage',
  unknown: 'Unknown',
};

type Reference = NonNullable<ConfigurationFinding['references']>[number];

const REFERENCE_TEXT: Record<Reference['type'], string> = {
  environment_variable: 'environment variable',
  placeholder: 'placeholder',
  secret_store: 'secret store',
};

/** "environment variable API_URL", or only the type when the analyzer withheld the name. */
function referenceText({ type, name }: Reference): string {
  return name === undefined ? REFERENCE_TEXT[type] : `${REFERENCE_TEXT[type]} ${name}`;
}

function Finding({
  finding,
  folderName,
}: {
  finding: ConfigurationFinding;
  folderName: string | undefined;
}) {
  const { filePath, line } = finding.location;
  return (
    <li className="finding">
      <div className="finding-heading">
        <span className="finding-label">{finding.label}</span>
        <span className="tag">{KIND_TEXT[finding.kind]}</span>
        <span className="tag">{STATUS_TEXT[finding.status]}</span>
        {finding.isLocal && <span className="tag">Local</span>}
        {finding.isGitIgnored && <span className="tag">Git-ignored</span>}
        {finding.environmentVariant && <span className="tag">{finding.environmentVariant}</span>}
      </div>
      <code className="finding-value">{finding.maskedValue}</code>
      {finding.references && (
        <div className="finding-source">
          Refers to: {finding.references.map(referenceText).join(', ')}
        </div>
      )}
      <div className="finding-source">
        {folderName !== undefined && <span>{folderName} › </span>}
        <span>{line === undefined ? filePath : `${filePath}:${String(line)}`}</span>
        <span> · {finding.configKeyPath}</span>
      </div>
    </li>
  );
}

function Section({
  title,
  findings,
  folderNames,
}: {
  title: string;
  findings: ConfigurationFinding[];
  folderNames: string[];
}) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId}>
        {title} ({findings.length})
      </h2>
      <ul className="findings">
        {findings.map((finding) => (
          <Finding
            key={`${String(finding.workspaceFolder)}:${finding.id}`}
            finding={finding}
            folderName={folderNames.length > 1 ? folderNames[finding.workspaceFolder] : undefined}
          />
        ))}
      </ul>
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
      <h2 id={headingId}>Problems ({diagnostics.length})</h2>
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
 * The results of a scan (contracts/webview-scan-messages.md, Results view). Everything from the
 * repository is rendered as React text nodes.
 */
export function ResultsList({
  findings,
  sourceFindings,
  diagnostics,
  folderNames,
  onOpenSource,
}: {
  findings: ConfigurationFinding[];
  sourceFindings: SourceFinding[];
  diagnostics: Diagnostic[];
  folderNames: string[];
  onOpenSource: OpenSource;
}) {
  if (findings.length === 0 && sourceFindings.length === 0 && diagnostics.length === 0) return null;
  return (
    <>
      <Section
        title="Dependencies"
        findings={findings.filter((f) => f.status !== 'unresolved')}
        folderNames={folderNames}
      />
      <Section
        title="Unresolved"
        findings={findings.filter((f) => f.status === 'unresolved')}
        folderNames={folderNames}
      />
      <SourceReferences findings={sourceFindings} folderNames={folderNames} onOpen={onOpenSource} />
      <Problems diagnostics={diagnostics} folderNames={folderNames} />
    </>
  );
}
