import { describe, expect, it } from 'vitest';
import { checkAccessibility, type Rule } from './a11y-checker.ts';

/** Renders markup into a fresh element in the document, for the checker to read. */
function tree(html: string): HTMLElement {
  document.body.innerHTML = `<div id="root">${html}</div>`;
  const root = document.getElementById('root');
  if (!root) throw new Error('no root');
  return root;
}

const rules = (html: string): Rule[] => checkAccessibility(tree(html)).map((v) => v.rule);

describe('the accessibility checker finds each planted fault', () => {
  it('finds nothing in a clean page', () => {
    expect(
      rules(`
        <main><h1>Title</h1>
          <button type="button">Go</button>
          <label>Search <input type="search"></label>
          <div role="group" aria-label="View"><button type="button" aria-pressed="false">List</button></div>
          <h2>Part</h2><h3>Detail</h3><h2>Another</h2>
          <p id="hint">Hint</p><button type="button" aria-describedby="hint">Help</button>
          <p aria-live="polite">One thing</p>
        </main>`),
    ).toEqual([]);
  });

  it('finds an unnamed button', () => {
    expect(rules('<button type="button"></button>')).toContain('name');
  });

  it('finds an unnamed input, and accepts one named by a label, a label wrapper or aria-label', () => {
    expect(rules('<input type="search">')).toContain('name');
    expect(rules('<label for="a">Name</label><input id="a">')).toEqual([]);
    expect(rules('<label>Name <input></label>')).toEqual([]);
    expect(rules('<input aria-label="Name">')).toEqual([]);
  });

  it('finds a control named only by an aria-labelledby that points nowhere', () => {
    expect(rules('<button type="button" aria-labelledby="gone"></button>')).toContain('name');
  });

  it('finds a region or group with no name, and accepts a named one', () => {
    expect(rules('<div role="group"><button type="button">x</button></div>')).toContain(
      'region-name',
    );
    expect(rules('<div role="search"></div>')).toContain('region-name');
    expect(
      rules('<div role="group" aria-label="View"><button type="button">x</button></div>'),
    ).toEqual([]);
    expect(rules('<fieldset><legend>Category</legend></fieldset>')).toEqual([]);
    expect(rules('<fieldset></fieldset>')).toContain('region-name');
  });

  it('finds a skipped heading level, and a page that starts below level two', () => {
    expect(rules('<h1>A</h1><h3>B</h3>')).toContain('heading-order');
    expect(rules('<h3>B</h3>')).toContain('heading-order');
    expect(rules('<h1>A</h1><h2>B</h2><h4>C</h4>')).toContain('heading-order');
  });

  it('accepts a heading that goes back up, and finds a second level-one heading or an empty one', () => {
    expect(rules('<h1>A</h1><h2>B</h2><h3>C</h3><h2>D</h2>')).toEqual([]);
    expect(rules('<h1>A</h1><h1>B</h1>')).toContain('heading-one');
    expect(rules('<h1>A</h1><h2></h2>')).toContain('name');
  });

  it('finds a duplicate id', () => {
    expect(rules('<p id="x">a</p><p id="x">b</p>')).toContain('unique-id');
  });

  it('finds a dangling reference', () => {
    expect(rules('<button type="button" aria-describedby="nowhere">Go</button>')).toContain(
      'reference',
    );
    expect(rules('<label for="nowhere">Name</label>')).toContain('reference');
    expect(rules('<div aria-controls="a b"></div>')).toContain('reference');
  });

  it('finds two live regions announcing one change, or one inside another', () => {
    expect(
      rules('<p aria-live="polite">Scan complete</p><div role="status">Scan complete</div>'),
    ).toContain('live-duplicate');
    expect(rules('<div aria-live="polite"><p role="status">Inside</p></div>')).toContain(
      'live-nested',
    );
    // Two regions saying different things are two changes, which is fine.
    expect(rules('<p aria-live="polite">One</p><p aria-live="polite">Two</p>')).toEqual([]);
    // A region switched off says nothing.
    expect(rules('<p aria-live="off">Same</p><p aria-live="polite">Same</p>')).toEqual([]);
  });

  it('finds something focusable inside what is hidden from the reader', () => {
    expect(rules('<div aria-hidden="true"><button type="button">x</button></div>')).toContain(
      'hidden-focusable',
    );
    expect(
      rules('<div aria-hidden="true"><button type="button" tabindex="-1">x</button></div>'),
    ).toEqual([]);
    expect(rules('<div aria-hidden="true"><span class="swatch"></span></div>')).toEqual([]);
  });

  it('finds a forced tab order, an image with no alt text and a second main region', () => {
    expect(rules('<button type="button" tabindex="3">x</button>')).toContain('tabindex');
    expect(rules('<img src="x">')).toContain('image-alt');
    expect(rules('<main></main><main></main>')).toContain('main');
  });

  it('does not count hidden things as unnamed', () => {
    expect(rules('<div hidden><button type="button"></button></div>')).toEqual([]);
    expect(
      rules('<div aria-hidden="true"><button type="button" tabindex="-1"></button></div>'),
    ).toEqual([]);
  });
});
