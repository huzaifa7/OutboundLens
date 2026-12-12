import { cleanup } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { HOSTILE_CORPUS, RAN_FLAG } from './hostile-corpus.ts';
import {
  attributesOf,
  installFlowStubs,
  readableText,
  showAllViews,
  skeleton,
  type Shown,
} from './render-helpers.ts';

beforeAll(installFlowStubs);
afterEach(cleanup);

/** Elements the product never draws from data. */
const FORBIDDEN_TAGS = ['script', 'img', 'a', 'iframe', 'style', 'link', 'object', 'embed', 'form'];

/**
 * The one link the panel draws: the graph library's own attribution (finding H-001). Its address
 * is fixed, holds no repository data, and nothing is sent unless the developer clicks it.
 */
const ATTRIBUTION_ADDRESS = 'https://reactflow.dev/attribution';
const isOwnAttribution = (element: Element): boolean =>
  element.tagName === 'A' && element.getAttribute('href') === ATTRIBUTION_ADDRESS;

/** Attributes allowed to carry a text label the product sets from data. */
const LABEL_ATTRIBUTES = new Set([
  'aria-label',
  'title',
  'aria-description',
  'value',
  'placeholder',
]);

function capturesFor(
  name: string,
  form: 'hostile' | 'benign',
): { shown: Shown[]; skeletons: string[] } {
  const entry = HOSTILE_CORPUS.find((candidate) => candidate.name === name);
  if (!entry) throw new Error(`no corpus entry ${name}`);
  const shown: Shown[] = [];
  const skeletons: string[] = [];
  showAllViews(entry, form, (view) => {
    shown.push({ view: view.view, root: view.root });
    skeletons.push(`${view.view}: ${skeleton(view.root)}`);
    // Keep text and attributes available after the next state replaces the tree.
    shown[shown.length - 1] = {
      view: view.view,
      root: view.root.cloneNode(true) as Element,
    };
  });
  return { shown, skeletons };
}

describe.each(HOSTILE_CORPUS.map((entry) => entry.name))('hostile string %s', (name) => {
  it('draws the same elements and attribute names as its benign twin (FR-007)', () => {
    const hostile = capturesFor(name, 'hostile').skeletons;
    cleanup();
    const benign = capturesFor(name, 'benign').skeletons;
    expect(hostile).toEqual(benign);
  });

  it('adds no element, handler, link or style from data, and runs nothing (FR-007, FR-008)', () => {
    const entry = HOSTILE_CORPUS.find((candidate) => candidate.name === name);
    if (!entry) throw new Error('missing');
    const { shown } = capturesFor(name, 'hostile');
    for (const { view, root } of shown) {
      for (const tag of FORBIDDEN_TAGS) {
        const found = [...root.querySelectorAll(tag)].filter(
          (element) => !isOwnAttribution(element),
        );
        expect(found.length, `${view}: <${tag}>`).toBe(0);
      }
      for (const attribute of attributesOf(root)) {
        expect(attribute.name.startsWith('on'), `${view}: ${attribute.name}`).toBe(false);
        if (attribute.value.includes(entry.value.slice(0, 40)) && entry.value.length > 3) {
          expect(
            LABEL_ATTRIBUTES.has(attribute.name),
            `${view}: ${attribute.tag}@${attribute.name} carries the string`,
          ).toBe(true);
        }
        if (attribute.name === 'href' || attribute.name === 'src') {
          expect(
            attribute.value,
            `${view}: ${attribute.tag}@${attribute.name} is not the library attribution`,
          ).toBe(ATTRIBUTION_ADDRESS);
        }
      }
    }
    expect((window as unknown as Record<string, unknown>)[RAN_FLAG]).toBeUndefined();
  });
});

describe('what a reader is told', () => {
  it.each(HOSTILE_CORPUS.map((entry) => entry.name))(
    'has the text of %s as text, in full or with the full original available (FR-009)',
    (name) => {
      const entry = HOSTILE_CORPUS.find((candidate) => candidate.name === name);
      if (!entry) throw new Error('missing');
      const { shown } = capturesFor(name, 'hostile');
      const everything = shown.map(({ root }) => readableText(root)).join('\n');
      // Line breaks are laid out as white space; compare with white space folded.
      const fold = (text: string): string => text.replace(/\s+/g, ' ');
      if (name === 'very-long') {
        expect(fold(everything)).toContain('A'.repeat(200));
      } else if (name === 'canary') {
        // The canary text appears only as the masked values the product is given; never searched here.
        expect(fold(everything).length).toBeGreaterThan(0);
      } else {
        expect(fold(everything)).toContain(fold(entry.value));
      }
    },
  );
});
