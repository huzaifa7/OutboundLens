import type {
  ConfigurationFinding,
  OpenSourcePayload,
  SourceFinding,
} from '@outboundlens/contracts';
import type { DependencyItem, Evidence } from './organise.ts';
import { UNASSIGNED_REASON_TEXT } from './reasons.ts';
import { CATEGORY_TEXT, KIND_TEXT, MATCHED_TEXT, PRODUCT_TEXT, STATUS_TEXT } from './text.ts';

type ConfigurationReference = NonNullable<ConfigurationFinding['references']>[number];

const REFERENCE_TEXT: Record<ConfigurationReference['type'], string> = {
  environment_variable: 'environment variable',
  placeholder: 'placeholder',
  secret_store: 'secret store',
};

/** "environment variable API_URL", or only the type when the analyzer withheld the name. */
function configurationReferenceText({ type, name }: ConfigurationReference): string {
  return name === undefined ? REFERENCE_TEXT[type] : `${REFERENCE_TEXT[type]} ${name}`;
}

/** Where an unresolved destination comes from, with the name only when the analyzer gave one. */
function sourceReferenceText({ type, name }: NonNullable<SourceFinding['reference']>): string {
  if (type === 'expression') return 'a value set elsewhere in the code';
  const kind = type === 'configuration_key' ? 'configuration key' : 'environment variable';
  return name === undefined ? kind : `${kind} ${name}`;
}

/** Asks the host to show a reference's code. Only ids are sent; the host knows where they are. */
export type OpenSource = (request: OpenSourcePayload) => void;

function SourceEvidence({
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
    <>
      <div className="source-actions">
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
      </div>
      {finding.reference && (
        <div className="finding-source">Refers to: {sourceReferenceText(finding.reference)}</div>
      )}
    </>
  );
}

function ConfigurationEvidence({
  finding,
  folderName,
  shownValue,
}: {
  finding: ConfigurationFinding;
  folderName: string | undefined;
  /** The value in the heading, which is not repeated. */
  shownValue: string;
}) {
  const { filePath, line } = finding.location;
  const place = line === undefined ? filePath : `${filePath}:${String(line)}`;
  return (
    <>
      <div className="finding-source">
        {folderName === undefined ? place : `${folderName} › ${place}`}
        <span> · {finding.configKeyPath}</span>
      </div>
      {finding.maskedValue !== shownValue && (
        <code className="finding-value">{finding.maskedValue}</code>
      )}
      {finding.references && (
        <div className="finding-source">
          Refers to: {finding.references.map(configurationReferenceText).join(', ')}
        </div>
      )}
    </>
  );
}

function EvidenceRow({
  evidence,
  folderName,
  shownValue,
  shownStatus,
  onOpen,
}: {
  evidence: Evidence;
  folderName: string | undefined;
  shownValue: string;
  /** The status in the heading, which is not repeated. */
  shownStatus: Evidence['finding']['status'];
  onOpen: OpenSource;
}) {
  const { finding } = evidence;
  const variant = evidence.origin === 'configuration' && evidence.finding.environmentVariant;
  return (
    <li>
      <div className="finding-heading">
        <span className="tag">{evidence.origin === 'source' ? 'Source' : 'Configuration'}</span>
        {evidence.origin === 'configuration' && (
          <span className="tag">{KIND_TEXT[evidence.finding.kind]}</span>
        )}
        {finding.status !== shownStatus && (
          <span className="tag">{STATUS_TEXT[finding.status]}</span>
        )}
      </div>
      {evidence.origin === 'source' ? (
        <SourceEvidence finding={evidence.finding} folderName={folderName} onOpen={onOpen} />
      ) : (
        <ConfigurationEvidence
          finding={evidence.finding}
          folderName={folderName}
          shownValue={shownValue}
        />
      )}
      {evidence.matched && evidence.origin === 'source' && (
        <div className="finding-source">
          {MATCHED_TEXT}: {evidence.finding.reference?.name}
        </div>
      )}
      {(finding.isLocal || finding.isGitIgnored || variant) && (
        <div className="finding-heading">
          {finding.isLocal && <span className="tag">Local</span>}
          {finding.isGitIgnored && <span className="tag">Git-ignored</span>}
          {variant && <span className="tag">{variant}</span>}
        </div>
      )}
    </li>
  );
}

/** Which kinds of file the evidence shown here is in. */
function originText(evidence: Evidence[]): string {
  const configuration = evidence.some((e) => e.origin === 'configuration');
  const source = evidence.some((e) => e.origin === 'source');
  if (configuration && source) return 'From configuration and source';
  return source ? 'From source' : 'From configuration';
}

/**
 * One dependency and its evidence (contracts/webview-dependency-view.md).
 * Everything from the repository is rendered as React text nodes.
 */
export function DependencyEntry({
  item,
  folderNames,
  onOpen,
}: {
  item: DependencyItem;
  folderNames: string[];
  onOpen: OpenSource;
}) {
  const { first, evidence, status, category, product } = item;
  const { label, maskedValue } = first.finding;
  const count = evidence.length;
  return (
    <li className="finding">
      <details open={count === 1}>
        <summary data-node-id={item.key}>
          <span className="finding-heading">
            <span className="finding-label">{label}</span>
            {category && (
              <span className="tag category">
                {/* The colour repeats the name, which is what carries the meaning. */}
                <span className={`swatch swatch-${category}`} aria-hidden="true" />
                {CATEGORY_TEXT[category]}
              </span>
            )}
            {product && <span className="tag product">{PRODUCT_TEXT[product]}</span>}
            <span className="tag">{STATUS_TEXT[status]}</span>
            {evidence.every((e) => e.finding.isLocal) && <span className="tag">Local</span>}
            {evidence.every((e) => e.finding.isGitIgnored) && (
              <span className="tag">Git-ignored</span>
            )}
            <span className="finding-source">
              {count === 1 ? '1 occurrence' : `${String(count)} occurrences`}
            </span>
          </span>
          {maskedValue !== '' && <code className="finding-value">{maskedValue}</code>}
          <span className="finding-source">
            {originText(evidence)}
            {item.libraries.length > 0 && ` · Through ${item.libraries.join(', ')}`}
          </span>
          {item.reasons.map(({ reason, project }) => (
            <span key={`${reason}:${project ?? ''}`} className="finding-source">
              {UNASSIGNED_REASON_TEXT[reason]}
              {project !== undefined && ` Project: ${project}`}
            </span>
          ))}
        </summary>
        <ul className="occurrences">
          {evidence.map((e) => (
            <EvidenceRow
              key={e.finding.id}
              evidence={e}
              folderName={
                folderNames.length > 1 ? folderNames[e.finding.workspaceFolder] : undefined
              }
              shownValue={maskedValue}
              shownStatus={status}
              onOpen={onOpen}
            />
          ))}
        </ul>
      </details>
    </li>
  );
}

export function DependencyList({
  items,
  folderNames,
  onOpen,
}: {
  items: DependencyItem[];
  folderNames: string[];
  onOpen: OpenSource;
}) {
  return (
    <ul className="findings dependencies">
      {items.map((item) => (
        <DependencyEntry key={item.key} item={item} folderNames={folderNames} onOpen={onOpen} />
      ))}
    </ul>
  );
}
