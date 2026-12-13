import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/** Every relative link and image of the pages a user reads leads somewhere (spec FR-019). */

const root = path.resolve(import.meta.dirname, '../..');

const pages = [
  'README.md',
  'src/extension/README.md',
  'samples/shop-demo/README.md',
  ...readdirSync(path.join(root, 'docs'), { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.md'))
    .map((f) => `docs/${f.replaceAll('\\', '/')}`),
];

interface Link {
  image: boolean;
  text: string;
  target: string;
}

/** Markdown links and images, and HTML images, outside code. */
function links(markdown: string): Link[] {
  const prose = markdown.replace(/^```[\s\S]*?^```/gm, '').replace(/`[^`\n]*`/g, '``');
  const written = [...prose.matchAll(/(!?)\[((?:[^[\]]|\[[^\]]*\])*)\]\(\s*<?([^)\s>]+)>?/g)].map(
    (m) => ({ image: m[1] === '!', text: m[2] ?? '', target: m[3] ?? '' }),
  );
  const html = [...prose.matchAll(/<img\b[^>]*>/g)].map((m) => ({
    image: true,
    text: /\balt="([^"]*)"/.exec(m[0])?.[1] ?? '',
    target: /\bsrc="([^"]*)"/.exec(m[0])?.[1] ?? '',
  }));
  return [...written, ...html];
}

describe.each(pages)('%s', (page) => {
  const found = links(readFileSync(path.join(root, page), 'utf8'));

  it('has no link or image to a file that does not exist', () => {
    const broken = found
      .map((link) => link.target)
      .filter((target) => !/^[a-z][a-z0-9+.-]*:|^#/i.test(target))
      .filter((target) => {
        const file = target.split('#')[0] ?? '';
        return !existsSync(path.resolve(root, path.dirname(page), decodeURIComponent(file)));
      })
      .map((target) => `${page} links to ${target}`);
    expect(broken).toEqual([]);
  });

  it('gives every image alternative text', () => {
    const bare = found
      .filter((link) => link.image && link.text.trim() === '')
      .map((link) => `${page} shows ${link.target} without alternative text`);
    expect(bare).toEqual([]);
  });
});
