import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { OpenSourcePayload } from '@outboundlens/contracts';
import { UNASSIGNED_REASON_TEXT } from '../results/reasons.ts';
import { CATEGORY_TEXT, PRODUCT_TEXT, STATUS_TEXT } from '../results/text.ts';
import type { EvidenceItem, Inspection, Owner, UnownedGroup } from './inspect.ts';

const NOTE =
  'This is what the repository contains. It does not show what the application does when it runs.';
const INCOMPLETE = 'The scan reached a limit, so this list may be incomplete.';
const HINT = 'Enter opens the file. Space shows it and keeps you here.';
/** How long after the last scroll its position is remembered, in milliseconds. */
const SETTLED = 200;
const UNOWNED_TEXT: Record<UnownedGroup['status'], string> = {
  shared: 'Shared',
  unattributed: 'Unattributed',
};

export const evidenceCountText = (count: number): string =>
  count === 1 ? '1 piece of evidence' : `${String(count)} pieces of evidence`;

function place({ folderName, filePath, line, column }: EvidenceItem): string {
  const position = [filePath, line, line === undefined ? undefined : column]
    .filter((part) => part !== undefined)
    .join(':');
  return folderName === undefined ? position : `${folderName} › ${position}`;
}

/** Where the code is written, saying plainly what the scan did not establish. */
function Written({ className, methodName }: Pick<EvidenceItem, 'className' | 'methodName'>) {
  if (className === undefined && methodName === undefined) {
    return <div className="finding-source">Class and method not known</div>;
  }
  return (
    <>
      <div className="finding-source">
        {className === undefined ? 'Class not known' : `Class: ${className}`}
      </div>
      <div className="finding-source">
        {methodName === undefined ? 'Method not known' : `Method: ${methodName}`}
      </div>
    </>
  );
}

function linkText({ link, libraries, settings }: Owner): string {
  switch (link) {
    case 'own':
      return "In this application's own files";
    case 'included':
      return "In files this application's project includes from elsewhere";
    case 'library':
      return `Only through the library ${libraries.join(', ')}`;
    case 'setting-name':
      return `Only because code reads a setting with the matching name ${settings.join(', ')}`;
  }
}

/** Asks for a file beside the view; `keepFocus` leaves the keyboard in the inspector. */
export type OpenEvidence = (request: OpenSourcePayload) => void;

/** A place in a file. Enter or a click moves into the file; Space only shows it. */
function Place({
  item,
  target,
  label,
  hint,
  onOpen,
}: {
  item: EvidenceItem;
  target: OpenSourcePayload['target'];
  label: string;
  /** The id of the sentence that says what the keys do. */
  hint: string;
  onOpen: OpenEvidence;
}) {
  const open = (keepFocus: boolean): void => {
    const { workspaceFolder, findingId } = item;
    onOpen({ workspaceFolder, findingId, target, placement: 'beside', keepFocus });
  };
  return (
    <button
      type="button"
      className="link-button"
      data-open={target}
      aria-describedby={hint}
      onClick={() => {
        open(false);
      }}
      onKeyDown={(event) => {
        if (event.key !== ' ') return;
        // Otherwise the button would also click itself, and move into the file.
        event.preventDefault();
        if (!event.repeat) open(true);
      }}
      onKeyUp={(event) => {
        if (event.key === ' ') event.preventDefault();
      }}
    >
      {label}
    </button>
  );
}

function Item({ item, hint, onOpen }: { item: EvidenceItem; hint: string; onOpen: OpenEvidence }) {
  const source = item.origin === 'source';
  const { declaredAt } = item;
  return (
    <li data-finding-id={item.findingId} tabIndex={-1}>
      <Place item={item} target="use" label={place(item)} hint={hint} onOpen={onOpen} />
      <div className="finding-heading">
        <span className="tag">{source ? 'Source' : 'Configuration'}</span>
        {item.status !== 'confirmed' && <span className="tag">{STATUS_TEXT[item.status]}</span>}
        {item.local && <span className="tag">Local</span>}
        {item.gitIgnored && <span className="tag">Git-ignored</span>}
        {item.environment !== undefined && <span className="tag">{item.environment}</span>}
      </div>
      {source ? (
        <>
          <Written
            {...(item.className !== undefined && { className: item.className })}
            {...(item.methodName !== undefined && { methodName: item.methodName })}
          />
          <div className="finding-source">{item.api}</div>
        </>
      ) : (
        <div className="finding-source">Key: {item.keyPath}</div>
      )}
      {item.value !== undefined && <code className="finding-value">{item.value}</code>}
      {item.refersTo.length > 0 && (
        <div className="finding-source">Refers to: {item.refersTo.join(', ')}</div>
      )}
      {item.through !== undefined && <div className="finding-source">Through {item.through}</div>}
      {item.matchedSetting !== undefined && (
        <div className="finding-source">Matched by setting name: {item.matchedSetting}</div>
      )}
      {declaredAt && (
        <div>
          <Place
            item={item}
            target="declaration"
            label={`Declared at ${declaredAt.filePath}:${String(declaredAt.line)}`}
            hint={hint}
            onOpen={onOpen}
          />
        </div>
      )}
    </li>
  );
}

function Evidence({
  items,
  hint,
  onOpen,
}: {
  items: EvidenceItem[];
  hint: string;
  onOpen: OpenEvidence;
}) {
  return (
    <ul className="inspector-items">
      {items.map((item) => (
        <Item key={item.findingId} item={item} hint={hint} onOpen={onOpen} />
      ))}
    </ul>
  );
}

/**
 * Everything the scan found about the selected dependency (contracts/inspector-view.md).
 * Everything from the repository is rendered as React text nodes.
 */
export function Inspector({
  inspection,
  scroll,
  onScrolled,
  onClose,
  onLeaveBackwards,
  onShowInList,
  onOpen,
}: {
  inspection: Inspection;
  /** How far down it was left, if this dependency has been looked at. */
  scroll: number | undefined;
  onScrolled: (to: number) => void;
  onClose: () => void;
  /** Shift+Tab from the first control. */
  onLeaveBackwards: () => void;
  onShowInList: () => void;
  onOpen: OpenEvidence;
}) {
  const hint = useId();
  const panel = useRef<HTMLElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  const [leftAt] = useState(scroll ?? 0);
  useLayoutEffect(() => {
    if (panel.current) panel.current.scrollTop = leftAt;
  }, [leftAt]);

  // Remembered once scrolling stops, or at once if the inspector goes away first.
  const unsaved = useRef<{ to: number; timer: ReturnType<typeof setTimeout> }>(undefined);
  const save = useRef(onScrolled);
  useEffect(() => {
    save.current = onScrolled;
  });
  useEffect(
    () => () => {
      if (!unsaved.current) return;
      clearTimeout(unsaved.current.timer);
      save.current(unsaved.current.to);
    },
    [],
  );
  const scrolled = (to: number): void => {
    clearTimeout(unsaved.current?.timer);
    unsaved.current = {
      to,
      timer: setTimeout(() => {
        unsaved.current = undefined;
        save.current(to);
      }, SETTLED),
    };
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      onClose();
    } else if (event.key === 'Tab' && event.shiftKey && event.target === first.current) {
      onLeaveBackwards();
    } else {
      return;
    }
    event.preventDefault();
  };

  const { owners, unowned, product, address, refersTo } = inspection;
  return (
    <section
      ref={panel}
      className="graph-inspector"
      aria-label="Dependency inspector"
      onKeyDown={onKeyDown}
      onScroll={(event) => {
        scrolled(event.currentTarget.scrollTop);
      }}
    >
      <h2 tabIndex={-1}>{inspection.name}</h2>
      <div className="inspector-actions">
        <button ref={first} type="button" onClick={onShowInList}>
          Show in list
        </button>
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
      <p className="inspector-facts">
        <span>
          {CATEGORY_TEXT[inspection.category]}
          {product && ` · ${PRODUCT_TEXT[product]}`}
        </span>
        <span>{STATUS_TEXT[inspection.status]}</span>
        {owners.length === 0 && unowned[0] && <span>{UNOWNED_TEXT[unowned[0].status]}</span>}
      </p>
      {refersTo.length > 0 ? (
        <p>Refers to: {refersTo.join(', ')}</p>
      ) : (
        address !== undefined && <code className="finding-value">{address}</code>
      )}
      <p className="subtitle">{NOTE}</p>
      {inspection.incomplete && <p>{INCOMPLETE}</p>}
      <h3>{evidenceCountText(inspection.evidenceCount)}</h3>
      <p id={hint} className="subtitle">
        {HINT}
      </p>
      {owners.map((owner) => (
        <section key={owner.applicationId} className="inspector-group">
          <h4>{owner.name}</h4>
          {owner.detail !== undefined && <div className="finding-source">{owner.detail}</div>}
          <p className="subtitle">{linkText(owner)}</p>
          <Evidence items={owner.evidence} hint={hint} onOpen={onOpen} />
        </section>
      ))}
      {unowned.map((group) => (
        <section
          key={`${group.status}:${group.reason}:${group.project ?? ''}`}
          className="inspector-group"
        >
          <h4>{UNOWNED_TEXT[group.status]}</h4>
          <p className="subtitle">
            {UNASSIGNED_REASON_TEXT[group.reason]}
            {group.project !== undefined && ` Project: ${group.project}`}
          </p>
          <Evidence items={group.evidence} hint={hint} onOpen={onOpen} />
        </section>
      ))}
    </section>
  );
}
