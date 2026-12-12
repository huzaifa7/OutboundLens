import { act, cleanup, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { validateWebviewMessage } from '@outboundlens/contracts';
import { installFlowStubs } from './flow-stubs.ts';
import { evidenceItems, inspector, showInspector } from './inspector-fixture.ts';
import { opened, owned, setting, source } from './view-fixtures.ts';

const DEP = '1'.padStart(32, 'd');
const CONFIG = setting();
const CODE = source({ declaredAt: { filePath: 'src/Api/Urls.cs', line: 3, column: 9 } });
const HINT = 'Enter opens the file. Space shows it and keeps you here.';

const show = () => showInspector(owned([CONFIG, CODE]), DEP);

const action = (name: string): HTMLElement => {
  const found = [...inspector().querySelectorAll<HTMLElement>('button')].find(
    (b) => b.textContent === name,
  );
  if (!found) throw new Error(`no action ${name}`);
  return found;
};
const USE = 'src/Api/Orders.cs:12:5';
const DECLARATION = 'Declared at src/Api/Urls.cs:3';
const ENTRY = 'src/Api/appsettings.json:7:3';

const sent = (findingId: string, target: string, keepFocus: boolean) => ({
  protocolVersion: '1.8',
  type: 'webview/openSource',
  payload: { workspaceFolder: 0, findingId, target, placement: 'beside', keepFocus },
});

describe('opening evidence from the inspector', () => {
  beforeAll(installFlowStubs);
  afterEach(cleanup);

  it('offers to open every piece of evidence and every declaration', () => {
    show();

    expect(evidenceItems()).toHaveLength(2);
    for (const name of [ENTRY, USE, DECLARATION]) expect(action(name).tagName).toBe('BUTTON');
  });

  it.each([
    [ENTRY, CONFIG.id, 'use'],
    [USE, CODE.id, 'use'],
    [DECLARATION, CODE.id, 'declaration'],
  ])('moves into the file when %s is clicked', (name, findingId, target) => {
    const app = show();

    fireEvent.click(action(name));

    expect(opened(app.vscode)).toEqual([sent(findingId, target, false)]);
    expect(opened(app.vscode).every((m) => validateWebviewMessage(m))).toBe(true);
  });

  it.each([
    ['Enter', '{Enter}', false],
    ['Space', ' ', true],
  ])('opens once on %s, staying in the inspector only for Space', async (_, keys, keepFocus) => {
    const user = userEvent.setup();
    const app = show();
    act(() => {
      action(USE).focus();
    });

    await user.keyboard(keys);

    expect(opened(app.vscode)).toEqual([sent(CODE.id, 'use', keepFocus)]);
    expect(document.activeElement).toBe(action(USE));
  });

  it('does the same for a declaration with Space', async () => {
    const user = userEvent.setup();
    const app = show();
    act(() => {
      action(DECLARATION).focus();
    });

    await user.keyboard(' ');

    expect(opened(app.vscode)).toEqual([sent(CODE.id, 'declaration', true)]);
  });

  it('says what Enter and Space do, and ties that to every action', () => {
    show();
    const hint = [...inspector().querySelectorAll('p')].find((p) => p.textContent === HINT);

    expect(hint).toBeDefined();
    for (const name of [ENTRY, USE, DECLARATION]) {
      expect(action(name).getAttribute('aria-describedby')).toBe(hint?.id);
    }
  });
});
