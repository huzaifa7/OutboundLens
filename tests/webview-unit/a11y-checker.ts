/**
 * A structural accessibility checker for the panel (Feature 9, research R6). It stands where an
 * off-the-shelf checker would, without a new dependency (the usual one is under a licence the
 * repository does not allow). It reads the rendered tree and reports, as plain findings:
 *
 *  - every control and region has an accessible name and a role;
 *  - headings are in order, with at most one level-one heading;
 *  - ids are unique and every `aria-*` reference points at something that exists;
 *  - no two live regions announce the same words, and none sits inside another;
 *  - nothing hidden from assistive technology can still take focus; no tab order is forced.
 *
 * `a11y-checker.test.ts` plants each fault, so the checker cannot pass by finding nothing.
 */

export type Rule =
  | 'name'
  | 'region-name'
  | 'heading-order'
  | 'heading-one'
  | 'unique-id'
  | 'reference'
  | 'live-duplicate'
  | 'live-nested'
  | 'hidden-focusable'
  | 'tabindex'
  | 'image-alt'
  | 'main';

export interface Violation {
  readonly rule: Rule;
  /** A short description of the element, for the message. */
  readonly where: string;
  readonly detail: string;
}

const CONTROL_ROLES = new Set([
  'button',
  'checkbox',
  'radio',
  'switch',
  'tab',
  'link',
  'textbox',
  'searchbox',
  'combobox',
  'slider',
  'spinbutton',
  'menuitem',
  'option',
]);

/** Roles that name a region the reader can jump to or hear announced; each needs a name. */
const REGION_ROLES = new Set([
  'region',
  'group',
  'search',
  'form',
  'application',
  'dialog',
  'list',
]);

const REFERENCE_ATTRIBUTES = [
  'aria-labelledby',
  'aria-describedby',
  'aria-controls',
  'aria-owns',
  'aria-activedescendant',
  'aria-flowto',
  'aria-details',
  'aria-errormessage',
];

const FOCUSABLE =
  'a[href], button, input:not([type="hidden"]), select, textarea, summary, [tabindex], [contenteditable="true"]';

function describe(element: Element): string {
  const id = element.id ? `#${element.id}` : '';
  const role = element.getAttribute('role');
  const classes = element.getAttribute('class')?.split(/\s+/).filter(Boolean).slice(0, 2).join('.');
  return `<${element.tagName.toLowerCase()}${id}${role ? ` role=${role}` : ''}${classes ? ` .${classes}` : ''}>`;
}

const textOf = (element: Element): string => element.textContent.replace(/\s+/g, ' ').trim();

/** Whether the element, or something above it, is hidden from the reader or from view. */
function hidden(element: Element): boolean {
  for (let node: Element | null = element; node; node = node.parentElement) {
    if (node.getAttribute('aria-hidden') === 'true') return true;
    if (node.hasAttribute('hidden')) return true;
  }
  return false;
}

/** The accessible name of an element, as far as a structural reading can tell. */
function accessibleName(element: Element, root: Element): string {
  const labelledBy = element.getAttribute('aria-labelledby');
  if (labelledBy) {
    const text = labelledBy
      .split(/\s+/)
      .map((id) => {
        const target = root.ownerDocument.getElementById(id);
        return target ? textOf(target) : '';
      })
      .join(' ')
      .trim();
    if (text) return text;
  }
  const label = element.getAttribute('aria-label')?.trim();
  if (label) return label;
  const tag = element.tagName.toLowerCase();
  if (tag === 'input' || tag === 'select' || tag === 'textarea') {
    const labels = (element as HTMLInputElement).labels;
    const fromLabel = labels
      ? [...labels]
          .map((candidate) => textOf(candidate))
          .join(' ')
          .trim()
      : '';
    if (fromLabel) return fromLabel;
    if (element.getAttribute('title')) return element.getAttribute('title') ?? '';
    return '';
  }
  if (tag === 'fieldset') return textOf(element.querySelector(':scope > legend') ?? element);
  if (tag === 'img') return element.getAttribute('alt')?.trim() ?? '';
  const content = textOf(element);
  if (content) return content;
  return element.getAttribute('title')?.trim() ?? '';
}

/** The name of a region: only what is given for it, never the text inside it. */
function regionName(element: Element, root: Element): string {
  if (element.tagName.toLowerCase() === 'fieldset') {
    return textOf(
      element.querySelector(':scope > legend') ?? root.ownerDocument.createElement('i'),
    );
  }
  const labelledBy = element.getAttribute('aria-labelledby');
  if (labelledBy) {
    const text = labelledBy
      .split(/\s+/)
      .map((id) =>
        textOf(root.ownerDocument.getElementById(id) ?? root.ownerDocument.createElement('i')),
      )
      .join(' ')
      .trim();
    if (text) return text;
  }
  return (element.getAttribute('aria-label') ?? element.getAttribute('title') ?? '').trim();
}

function isControl(element: Element): boolean {
  const role = element.getAttribute('role');
  if (role) return CONTROL_ROLES.has(role);
  const tag = element.tagName.toLowerCase();
  if (tag === 'button' || tag === 'select' || tag === 'textarea') return true;
  if (tag === 'a') return element.hasAttribute('href');
  if (tag === 'input') return element.getAttribute('type') !== 'hidden';
  return false;
}

function isRegion(element: Element): boolean {
  const role = element.getAttribute('role');
  if (role) return REGION_ROLES.has(role);
  const tag = element.tagName.toLowerCase();
  if (tag === 'fieldset') return true;
  // A section or aside is a region only once it has a name; one with no name is not a landmark.
  return false;
}

function liveRegions(root: Element): Element[] {
  return [
    ...root.querySelectorAll('[aria-live], [role="status"], [role="alert"], [role="log"]'),
  ].filter((element) => {
    const live = element.getAttribute('aria-live');
    return live !== 'off' && !hidden(element);
  });
}

/** Every problem the rules find in the tree under `root`. */
export function checkAccessibility(root: Element): Violation[] {
  const found: Violation[] = [];
  const add = (rule: Rule, element: Element, detail: string): void => {
    found.push({ rule, where: describe(element), detail });
  };

  // Names and roles of controls and regions.
  for (const element of root.querySelectorAll('*')) {
    if (hidden(element)) continue;
    if (isControl(element) && accessibleName(element, root) === '') {
      add('name', element, 'a control with no accessible name');
    }
    if (isRegion(element) && regionName(element, root) === '') {
      add('region-name', element, 'a region with no name');
    }
    if (element.tagName.toLowerCase() === 'img' && !element.hasAttribute('alt')) {
      add('image-alt', element, 'an image with no alt text');
    }
    const tabindex = element.getAttribute('tabindex');
    if (tabindex !== null && Number(tabindex) > 0) {
      add('tabindex', element, 'a tab order forced with a positive tabindex');
    }
  }

  // Headings in order.
  const headings = [...root.querySelectorAll('h1, h2, h3, h4, h5, h6, [role="heading"]')].filter(
    (element) => !hidden(element),
  );
  let previous = 0;
  let levelOnes = 0;
  for (const heading of headings) {
    const level = /^h[1-6]$/i.test(heading.tagName)
      ? Number(heading.tagName.slice(1))
      : Number(heading.getAttribute('aria-level') ?? '2');
    if (level === 1) levelOnes += 1;
    if (previous === 0 ? level > 2 : level > previous + 1) {
      add(
        'heading-order',
        heading,
        `heading level ${String(level)} follows level ${String(previous)}`,
      );
    }
    if (textOf(heading) === '') add('name', heading, 'an empty heading');
    previous = level;
  }
  if (levelOnes > 1) add('heading-one', root, `${String(levelOnes)} level-one headings`);

  // Landmarks.
  const mains = root.querySelectorAll('main, [role="main"]');
  if (mains.length > 1) add('main', root, `${String(mains.length)} main regions`);

  // Unique ids, and references that resolve.
  const seen = new Map<string, number>();
  for (const element of root.querySelectorAll('[id]')) {
    seen.set(element.id, (seen.get(element.id) ?? 0) + 1);
  }
  for (const [id, count] of seen) {
    if (count > 1) add('unique-id', root, `the id ${id} is used ${String(count)} times`);
  }
  const doc = root.ownerDocument;
  for (const element of root.querySelectorAll('*')) {
    for (const attribute of REFERENCE_ATTRIBUTES) {
      const value = element.getAttribute(attribute);
      if (value === null) continue;
      for (const id of value.split(/\s+/).filter(Boolean)) {
        if (!doc.getElementById(id))
          add('reference', element, `${attribute} points at missing id ${id}`);
      }
    }
    const forId = element.tagName.toLowerCase() === 'label' ? element.getAttribute('for') : null;
    if (forId && !doc.getElementById(forId))
      add('reference', element, `label for ${forId} has no target`);
  }

  // Hidden from the reader, yet focusable.
  for (const element of root.querySelectorAll('[aria-hidden="true"]')) {
    const focusable = element.matches(FOCUSABLE)
      ? [element]
      : [...element.querySelectorAll(FOCUSABLE)];
    for (const target of focusable) {
      const tabindex = target.getAttribute('tabindex');
      const disabled = (target as HTMLButtonElement).disabled;
      if (tabindex === '-1' || disabled) continue;
      add('hidden-focusable', target, 'focusable inside aria-hidden');
    }
  }

  // Live regions: none inside another, and no two saying the same thing.
  const live = liveRegions(root);
  const said = new Map<string, Element>();
  for (const region of live) {
    const parentLive = region.parentElement?.closest(
      '[aria-live], [role="status"], [role="alert"], [role="log"]',
    );
    if (parentLive && live.includes(parentLive))
      add('live-nested', region, 'a live region inside another');
    const words = textOf(region);
    if (words === '') continue;
    const first = said.get(words);
    if (first)
      add('live-duplicate', region, `says the same as ${describe(first)}: "${words.slice(0, 60)}"`);
    else said.set(words, region);
  }

  return found;
}

/** The checker's findings as one line each, for a test message. */
export const report = (violations: readonly Violation[]): string[] =>
  violations.map(({ rule, where, detail }) => `${rule}: ${where} ${detail}`);
