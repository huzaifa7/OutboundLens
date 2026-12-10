import type { SourceFinding } from '@outboundlens/contracts';

/** One destination and everywhere it is referred to (data-model.md SourceReferenceGroup). */
export interface SourceReferenceGroup extends Pick<
  SourceFinding,
  'category' | 'status' | 'literalType' | 'label' | 'maskedValue' | 'reference'
> {
  key: string;
  isLocal: boolean;
  isGitIgnored: boolean;
  occurrences: SourceFinding[];
}

/** Ordinal, so the order does not depend on the user's locale. */
const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const byPlace = (a: SourceFinding, b: SourceFinding): number =>
  a.workspaceFolder - b.workspaceFolder ||
  compare(a.location.filePath, b.location.filePath) ||
  a.location.line - b.location.line ||
  a.location.column - b.location.column;

/** Groups in the order of their first occurrence. */
export function groupSources(findings: readonly SourceFinding[]): SourceReferenceGroup[] {
  const groups = new Map<string, SourceReferenceGroup>();
  for (const finding of [...findings].sort(byPlace)) {
    const group = groups.get(finding.groupKey);
    if (group) {
      group.occurrences.push(finding);
      group.isLocal &&= finding.isLocal;
      group.isGitIgnored &&= finding.isGitIgnored;
      continue;
    }
    const { category, status, literalType, label, maskedValue, reference } = finding;
    groups.set(finding.groupKey, {
      key: finding.groupKey,
      category,
      status,
      literalType,
      label,
      maskedValue,
      ...(reference ? { reference } : {}),
      isLocal: finding.isLocal,
      isGitIgnored: finding.isGitIgnored,
      occurrences: [finding],
    });
  }
  return [...groups.values()];
}
