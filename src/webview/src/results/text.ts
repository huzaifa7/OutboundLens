import type { ConfigurationFinding } from '@outboundlens/contracts';

/** The status of a configuration finding or a source reference, in words. */
export const STATUS_TEXT: Record<ConfigurationFinding['status'], string> = {
  confirmed: 'Confirmed',
  inferred: 'Inferred',
  unresolved: 'Unresolved',
};
