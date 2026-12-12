/**
 * Prints the security audit as a table (Feature 9, spec FR-025): one row for each kind of message
 * and each place untrusted text is shown, from `tests/security/audit-records.ts`, the data the
 * inventory test keeps honest. Used to write the hardening report:
 *
 *   node scripts/audit-table.ts
 */
import { pathToFileURL } from 'node:url';
import { AUDIT_RECORDS, type AuditRecord } from '../tests/security/audit-records.ts';

const cell = (text: string): string => (text === '' ? 'none' : text.replaceAll('|', '\\|'));

/** The tests that prove a record, as `file: test` pairs. */
const proofs = (record: AuditRecord): string =>
  record.provedBy.map((proof) => `${proof.file}: ${proof.test}`).join('<br>');

export function auditTable(records: readonly AuditRecord[] = AUDIT_RECORDS): string {
  return [
    '| id | what it carries and who controls it | how it is made safe | proved by | not checked |',
    '| --- | --- | --- | --- | --- |',
    ...records.map(
      (record) =>
        `| ${record.id} | ${cell(record.source)} | ${cell(record.madeSafeBy)} | ${cell(proofs(record))} | ${cell(record.notChecked)} |`,
    ),
  ].join('\n');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  console.log(auditTable());
  console.log(`\n${String(AUDIT_RECORDS.length)} records.`);
}
