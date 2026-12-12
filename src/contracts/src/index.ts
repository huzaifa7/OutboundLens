/**
 * @outboundlens/contracts: versioned contracts shared across the host, Webview and analyzer.
 * The JSON Schemas in ../schemas are canonical; everything under ./generated is derived from
 * them by `npm run contracts:generate` and checked for freshness by `npm run contracts:check`.
 */
import * as generated from './generated/validators.js';
import type { Validator } from './generated/validators.js';

export type * from './generated/types.ts';
export type { ValidationError, Validator } from './generated/validators.js';
export * from './generated/validators.js';

/** The protocol version spoken by this build (research R4). */
export const PROTOCOL_VERSION = '1.8';

export const SCHEMA_NAMES = [
  'analyzer-notification',
  'analyzer-request',
  'analyzer-response',
  'application',
  'attribution',
  'category',
  'confidence',
  'configuration-finding',
  'diagnostic',
  'external-dependency',
  'health-result',
  'review-project',
  'scan-summary',
  'source-finding',
  'source-location',
  'unassigned',
  'webview-message',
] as const;

export type SchemaName = (typeof SCHEMA_NAMES)[number];

/** Every validator, keyed by schema name (the file name without `.schema.json`). */
export const validators: Record<SchemaName, Validator<unknown>> = {
  'analyzer-notification': generated.validateAnalyzerNotification,
  'analyzer-request': generated.validateAnalyzerRequest,
  'analyzer-response': generated.validateAnalyzerResponse,
  application: generated.validateApplication,
  attribution: generated.validateAttribution,
  category: generated.validateCategory,
  confidence: generated.validateConfidence,
  'configuration-finding': generated.validateConfigurationFinding,
  diagnostic: generated.validateDiagnostic,
  'external-dependency': generated.validateExternalDependency,
  'health-result': generated.validateHealthResult,
  'review-project': generated.validateReviewProject,
  'scan-summary': generated.validateScanSummary,
  'source-finding': generated.validateSourceFinding,
  'source-location': generated.validateSourceLocation,
  unassigned: generated.validateUnassigned,
  'webview-message': generated.validateWebviewMessage,
};

/** The major part of a MAJOR.MINOR protocol version, or NaN. */
export function protocolMajor(version: string): number {
  return Number(/^(\d+)\.\d+$/.exec(version)?.[1] ?? Number.NaN);
}
