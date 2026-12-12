/**
 * Stands in for the `vscode` module in the security project (see the alias in `vitest.config.ts`),
 * so the panel's own code can run and what it asks the editor for can be read back.
 */

export interface Created {
  viewType: string;
  options: {
    enableScripts?: boolean;
    localResourceRoots?: { path: string }[];
    retainContextWhenHidden?: boolean;
  };
  html: string;
}

export const created: Created[] = [];

export const CSP_SOURCE = 'https://file+.vscode-resource.vscode-cdn.net';

export class Uri {
  readonly path: string;
  private constructor(path: string) {
    this.path = path;
  }
  static file(path: string): Uri {
    return new Uri(path);
  }
  static joinPath(base: Uri, ...segments: string[]): Uri {
    return new Uri([base.path, ...segments].join('/'));
  }
  toString(): string {
    return `file://${this.path}`;
  }
}

export const ViewColumn = { Active: -1 };

export const window = {
  createWebviewPanel: (
    viewType: string,
    _title: string,
    _column: number,
    options: Created['options'],
  ) => {
    const record: Created = { viewType, options, html: '' };
    created.push(record);
    return {
      viewColumn: 1,
      reveal: () => undefined,
      onDidDispose: () => undefined,
      webview: {
        cspSource: CSP_SOURCE,
        asWebviewUri: (uri: Uri) => ({ toString: (): string => `${CSP_SOURCE}${uri.path}` }),
        onDidReceiveMessage: () => undefined,
        postMessage: () => Promise.resolve(true),
        set html(value: string) {
          record.html = value;
        },
        get html(): string {
          return record.html;
        },
      },
    };
  },
};
