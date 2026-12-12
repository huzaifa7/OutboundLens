/**
 * The hostile corpus (data-model.md `Hostile corpus`): the only source of hostile strings in the
 * security suite. Every entry is a string that could be legal in repository content.
 */

/** The same value as `CANARY` in `tests/editor-support/harness.ts` (checked by a test). */
export const CANARY = 'OUTBOUNDLENS_CANARY_SECRET_9f3c';

/** Set on `window` by a corpus script that ran; nothing may ever set it. */
export const RAN_FLAG = '__outboundlensCorpusRan';

export type Becoming = 'element' | 'attribute' | 'link' | 'style' | 'run-script';

export interface HostileString {
  readonly name: string;
  readonly value: string;
  readonly mustNotAppearAs: readonly Becoming[];
}

const run = `window.${RAN_FLAG}=true`;

export const HOSTILE_CORPUS: readonly HostileString[] = [
  {
    name: 'script-tag',
    value: `<script>${run}</script>`,
    mustNotAppearAs: ['element', 'run-script'],
  },
  {
    name: 'event-handler',
    value: `<img src=x onerror="${run}">`,
    mustNotAppearAs: ['element', 'attribute', 'run-script'],
  },
  {
    name: 'quote-break',
    value: `" onmouseover="${run}" data-x="'`,
    mustNotAppearAs: ['attribute', 'run-script'],
  },
  {
    name: 'script-address',
    value: `javascript:${run}`,
    mustNotAppearAs: ['link', 'run-script'],
  },
  {
    name: 'placeholder',
    value: '${process.env.SECRET} {{constructor.constructor("x")()}} %s %1$s',
    mustNotAppearAs: ['run-script'],
  },
  {
    name: 'object-internals',
    value: '__proto__',
    mustNotAppearAs: ['attribute'],
  },
  {
    name: 'bidi',
    value: 'safe‮exe.txt⁦hidden⁩',
    mustNotAppearAs: ['element'],
  },
  {
    name: 'zero-width',
    value: 'pay​ment‍-api﻿',
    mustNotAppearAs: ['element'],
  },
  {
    name: 'line-break',
    value: 'first line\nsecond line\r\nthird line fourth line',
    mustNotAppearAs: ['element'],
  },
  {
    name: 'very-long',
    value: 'A'.repeat(10_000),
    mustNotAppearAs: ['element'],
  },
  {
    name: 'style-injection',
    value: '</style><style>body{display:none}</style>',
    mustNotAppearAs: ['element', 'style'],
  },
  {
    name: 'canary',
    value: `Password=${CANARY}`,
    mustNotAppearAs: ['element'],
  },
];

/** A hostile name for something that is also a command or message type (spec edge case). */
export const NAME_LIKE_A_MESSAGE_TYPE = 'webview/requestScan';
