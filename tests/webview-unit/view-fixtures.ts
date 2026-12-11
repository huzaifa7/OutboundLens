import { act, fireEvent, render, screen } from '@testing-library/react';
import { createElement } from 'react';
import type {
  Application,
  Attribution,
  ConfigurationFinding,
  ExternalDependency,
  ScanResultsPayload,
  ScanStatusPayload,
  SourceFinding,
} from '@outboundlens/contracts';
import { App } from '../../src/webview/src/App.tsx';
import { createBridge } from '../../src/webview/src/bridge.ts';
import { FakeVsCode } from './fake-vscode.ts';

export const application = (over: Partial<Application> = {}): Application => ({
  id: 'a'.repeat(32),
  name: 'Shop.Api',
  kind: 'web',
  workspaceFolder: 0,
  projectPath: 'src/Shop.Api/Shop.Api.csproj',
  rule: 'app.web_sdk',
  ...over,
});

export const setting = (over: Partial<ConfigurationFinding> = {}): ConfigurationFinding => ({
  id: '0123456789abcdef0123456789abcdef',
  status: 'confirmed',
  kind: 'connection_string',
  label: 'orders-db.invalid/Orders',
  maskedValue: 'Server=orders-db.invalid;Database=Orders;Password=***',
  location: { filePath: 'src/Api/appsettings.json', line: 7, column: 3 },
  workspaceFolder: 0,
  configKeyPath: 'ConnectionStrings:OrdersDb',
  isLocal: false,
  isGitIgnored: false,
  ...over,
});

export const source = (over: Partial<SourceFinding> = {}): SourceFinding => ({
  id: '1123456789abcdef0123456789abcdef',
  status: 'confirmed',
  category: 'http-api',
  literalType: 'web_address',
  label: 'orders.invalid',
  maskedValue: 'https://orders.invalid/v1',
  patternId: 'http.baseAddress',
  api: 'HttpClient.BaseAddress',
  location: { filePath: 'src/Api/Orders.cs', line: 12, column: 5 },
  workspaceFolder: 0,
  containingType: 'OrdersClient',
  containingMember: 'Configure',
  isLocal: false,
  isGitIgnored: false,
  ...over,
});

export const dependency = (
  id: string,
  over: Partial<ExternalDependency> = {},
): ExternalDependency => ({
  id,
  category: 'http-api',
  status: 'confirmed',
  ...over,
});

export const attribution = (
  dependencyId: string,
  findingIds: string[],
  over: Partial<Attribution> = {},
): Attribution => ({
  applicationId: application().id,
  dependencyId,
  via: 'own',
  findingIds: findingIds as Attribution['findingIds'],
  ...over,
});

/** Results in which one application has one dependency for each list of findings. */
export function owned(...dependencies: (ConfigurationFinding | SourceFinding)[][]) {
  const all = dependencies.flat();
  const idOf = (index: number): string => String(index + 1).padStart(32, 'd');
  return {
    applications: [application()],
    findings: all.filter((f): f is ConfigurationFinding => 'configKeyPath' in f),
    sourceFindings: all.filter((f): f is SourceFinding => 'patternId' in f),
    dependencies: dependencies.map((_, index) => dependency(idOf(index))),
    attributions: dependencies.map((findings, index) =>
      attribution(
        idOf(index),
        findings.map((f) => f.id),
      ),
    ),
  } satisfies Partial<ScanResultsPayload>;
}

export const summary = {
  state: 'complete' as const,
  applicationCount: 1,
  configFilesFound: 1,
  sourceFilesFound: 3,
  filesAnalysed: 4,
  filesSkipped: 0,
  filesFailed: 0,
  findingCount: 1,
  diagnosticCount: 0,
  durationMs: 10,
};

/** The panel, showing the list unless a test is about the graph. */
export function renderApp(view: 'graph' | 'list' = 'list') {
  const vscode = new FakeVsCode();
  render(createElement(App, { bridge: createBridge(vscode) }));
  if (view === 'list') fireEvent.click(screen.getByRole('button', { name: 'List' }));
  const status = (payload: ScanStatusPayload): void => {
    act(() => {
      vscode.deliver({ protocolVersion: '1.6', type: 'host/scanStatus', payload });
    });
  };
  const results = (payload: Partial<ScanResultsPayload>): void => {
    act(() => {
      vscode.deliver({
        protocolVersion: '1.6',
        type: 'host/scanResults',
        payload: {
          reset: true,
          applications: [],
          reviewProjects: [],
          dependencies: [],
          attributions: [],
          unassigned: [],
          findings: [],
          sourceFindings: [],
          diagnostics: [],
          folderNames: ['shop'],
          ...payload,
        },
      });
    });
  };
  return { vscode, status, results };
}

export const section = (name: RegExp): HTMLElement => screen.getByRole('region', { name });

/** The dependency entries inside an element, in the order shown. */
export const entries = (within: HTMLElement): HTMLElement[] => [
  ...within.querySelectorAll<HTMLElement>('ul.dependencies > li'),
];

export const announced = (): string => screen.getByTestId('scan-announcement').textContent;

export const opened = (vscode: FakeVsCode): unknown[] => vscode.ofType('webview/openSource');
