import { CATEGORY_TEXT, PRODUCT_TEXT, STATUS_TEXT } from '../results/text.ts';
import type { GraphDescription } from './describe.ts';

/** The most connections named before the rest are only counted (FR-033). */
const NAMED = 10;

interface Joined {
  name: string;
  indirect: boolean;
}

function connections(verb: string, joined: Joined[]): string {
  if (joined.length === 0) return 'no connections';
  const names = [...joined]
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .slice(0, NAMED)
    .map(({ name, indirect }) => (indirect ? `${name} indirectly` : name));
  const more = joined.length - names.length;
  return `${verb} ${names.join(', ')}${more > 0 ? `, and ${String(more)} more` : ''}`;
}

/** What a screen reader says for each node, which is everything the drawing shows about it. */
export function spokenDescriptions(graph: GraphDescription): Map<string, string> {
  const names = new Map(
    [...graph.applications, ...graph.dependencies].map((node) => [node.id, node.name]),
  );
  const joined = new Map<string, Joined[]>();
  const add = (from: string, to: string, indirect: boolean): void => {
    const list = joined.get(from) ?? [];
    list.push({ name: names.get(to) ?? '', indirect });
    joined.set(from, list);
  };
  for (const { applicationId, dependencyId, indirect } of graph.lines) {
    add(applicationId, dependencyId, indirect);
    add(dependencyId, applicationId, indirect);
  }

  return new Map([
    ...graph.applications.map(({ id, name, detail }): [string, string] => [
      id,
      [name, 'application', detail && `in ${detail}`, connections('uses', joined.get(id) ?? [])]
        .filter(Boolean)
        .join(', '),
    ]),
    ...graph.dependencies.map((node): [string, string] => [
      node.id,
      [
        node.name,
        'dependency',
        CATEGORY_TEXT[node.category],
        node.product && PRODUCT_TEXT[node.product],
        STATUS_TEXT[node.status].toLowerCase(),
        node.unowned,
        node.detail && `found in ${node.detail}`,
        connections('used by', joined.get(node.id) ?? []),
      ]
        .filter(Boolean)
        .join(', '),
    ]),
  ]);
}
