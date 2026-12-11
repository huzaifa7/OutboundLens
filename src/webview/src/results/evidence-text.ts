import type { ConfigurationFinding, SourceFinding } from '@outboundlens/contracts';

/** How the list view and the inspector word what a piece of evidence refers to. */

type ConfigurationReference = NonNullable<ConfigurationFinding['references']>[number];

const REFERENCE_TEXT: Record<ConfigurationReference['type'], string> = {
  environment_variable: 'environment variable',
  placeholder: 'placeholder',
  secret_store: 'secret store',
};

/** "environment variable API_URL", or only the type when the analyzer withheld the name. */
export function configurationReferenceText({ type, name }: ConfigurationReference): string {
  return name === undefined ? REFERENCE_TEXT[type] : `${REFERENCE_TEXT[type]} ${name}`;
}

/** Where an unresolved destination comes from, with the name only when the analyzer gave one. */
export function sourceReferenceText({
  type,
  name,
}: NonNullable<SourceFinding['reference']>): string {
  if (type === 'expression') return 'a value set elsewhere in the code';
  const kind = type === 'configuration_key' ? 'configuration key' : 'environment variable';
  return name === undefined ? kind : `${kind} ${name}`;
}
