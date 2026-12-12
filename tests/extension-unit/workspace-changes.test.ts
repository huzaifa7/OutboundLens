import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WATCH_PATTERN } from '../../src/extension/src/scan/change-filter.ts';
import {
  watchWorkspaceChanges,
  type FileWatcher,
} from '../../src/extension/src/scan/workspace-changes.ts';

const touching = vi.fn<(folder: number, path: string) => boolean>();

interface FakeWatcher extends FileWatcher {
  folder: string;
  pattern: string;
  disposed: boolean;
  /** A file is created, changed or deleted. */
  emit(path: string): void;
}

function setup(initial: string[] = ['/work/shop']) {
  let folders = initial;
  const watchers: FakeWatcher[] = [];
  const removals: FakeWatcher[] = [];
  touching.mockReset();
  touching.mockReturnValue(false);
  const folderListeners = new Set<() => void>();
  const marked = vi.fn();
  const stopped = vi.fn();
  const subscription = watchWorkspaceChanges({
    folders: () => folders.map((path) => ({ path })),
    watch: (folder, pattern, onEvent): FileWatcher => {
      const watcher: FakeWatcher = {
        folder,
        pattern,
        disposed: false,
        emit: (path) => {
          onEvent(path);
        },
        dispose: () => {
          watcher.disposed = true;
        },
      };
      watchers.push(watcher);
      return watcher;
    },
    onFoldersChanged: (listener) => {
      folderListeners.add(listener);
      return {
        dispose: () => {
          folderListeners.delete(listener);
        },
      };
    },
    watchRemovals: (folder, onEvent): FileWatcher => {
      const watcher: FakeWatcher = {
        folder,
        pattern: 'removals',
        disposed: false,
        emit: (path) => {
          onEvent(path);
        },
        dispose: () => {
          watcher.disposed = true;
        },
      };
      removals.push(watcher);
      return watcher;
    },
    resultsUse: touching,
    markOutOfDate: marked,
    stopScan: stopped,
  });
  return {
    watchers,
    removals,
    marked,
    stopped,
    subscription,
    folderListeners,
    changeFolders: (next: string[]) => {
      folders = next;
      for (const listener of folderListeners) listener();
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('watching the workspace for changes (FR-003, FR-024, FR-025)', () => {
  it('watches each folder for the kinds of file the scan reads, and nothing else', () => {
    const { watchers } = setup(['/work/shop', '/work/billing']);

    expect(watchers.map((w) => [w.folder, w.pattern])).toEqual([
      ['/work/shop', WATCH_PATTERN],
      ['/work/billing', WATCH_PATTERN],
    ]);
  });

  it('marks the results out of date after a change to a file the scan reads', () => {
    const { watchers, marked } = setup();

    watchers[0]?.emit('/work/shop/src/Api/appsettings.json');
    expect(marked).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);

    expect(marked).toHaveBeenCalledTimes(1);
  });

  it('ignores build output, vendor folders and generated files', () => {
    const { watchers, marked } = setup();

    watchers[0]?.emit('/work/shop/src/Api/bin/Debug/appsettings.json');
    watchers[0]?.emit('/work/shop/node_modules/x/a.cs');
    watchers[0]?.emit('/work/shop/src/Api/Model.g.cs');
    watchers[0]?.emit('/work/shop/README.md');
    vi.advanceTimersByTime(60_000);

    expect(marked).not.toHaveBeenCalled();
  });

  it('judges a path inside its folder only, not the folders above it', () => {
    const { watchers, marked } = setup(['/home/me/vendor/shop']);

    watchers[0]?.emit('/home/me/vendor/shop/src/Program.cs');
    vi.advanceTimersByTime(1000);

    expect(marked).toHaveBeenCalledTimes(1);
  });

  it('gives one mark for a thousand changes, as in a branch switch', () => {
    const { watchers, marked } = setup();

    for (let i = 0; i < 1000; i++) watchers[0]?.emit(`/work/shop/src/File${String(i)}.cs`);
    vi.advanceTimersByTime(5000);

    expect(marked).toHaveBeenCalledTimes(1);
  });

  it('marks again for a change made well after the last one', () => {
    const { watchers, marked } = setup();

    watchers[0]?.emit('/work/shop/a.cs');
    vi.advanceTimersByTime(5000);
    watchers[0]?.emit('/work/shop/b.cs');
    vi.advanceTimersByTime(5000);

    expect(marked).toHaveBeenCalledTimes(2);
  });

  it('marks the results when a folder is added, and watches it', () => {
    const { watchers, marked, changeFolders } = setup();

    changeFolders(['/work/shop', '/work/billing']);

    expect(marked).toHaveBeenCalledTimes(1);
    const live = watchers.filter((w) => !w.disposed);
    expect(live.map((w) => w.folder)).toEqual(['/work/shop', '/work/billing']);
  });

  it('marks the results when a folder is removed, and stops watching it', () => {
    const { watchers, marked, changeFolders } = setup(['/work/shop', '/work/billing']);

    changeFolders(['/work/shop']);

    expect(marked).toHaveBeenCalledTimes(1);
    expect(watchers.filter((w) => !w.disposed).map((w) => w.folder)).toEqual(['/work/shop']);
    // What a removed folder's watcher says afterwards is not heard.
    watchers[1]?.emit('/work/billing/a.cs');
    vi.advanceTimersByTime(5000);
    expect(marked).toHaveBeenCalledTimes(1);
  });

  it('stops a running scan when the last folder is closed, and not before', () => {
    const { stopped, changeFolders } = setup(['/work/shop', '/work/billing']);

    changeFolders(['/work/shop']);
    expect(stopped).not.toHaveBeenCalled();
    changeFolders([]);

    expect(stopped).toHaveBeenCalledTimes(1);
  });

  it('marks the results when a folder that held evidence is deleted or moved', () => {
    const { removals, marked } = setup(['/work/shop', '/work/billing']);
    touching.mockImplementation((folder, path) => folder === 1 && path === 'src/Orders');

    removals[0]?.emit('/work/shop/src/Orders');
    vi.advanceTimersByTime(5000);
    expect(marked).not.toHaveBeenCalled();
    removals[1]?.emit('/work/billing/src/Orders');
    vi.advanceTimersByTime(5000);

    expect(marked).toHaveBeenCalledTimes(1);
  });

  it('ignores the removal of anything the results do not use, or that the scan leaves out', () => {
    const { removals, marked } = setup();
    touching.mockReturnValue(true);

    removals[0]?.emit('/work/shop/src/Api/bin/Debug');
    removals[0]?.emit('/work/shop/node_modules');
    removals[0]?.emit('/work/elsewhere/src');
    vi.advanceTimersByTime(5000);

    expect(marked).not.toHaveBeenCalled();
    touching.mockReturnValue(false);
    removals[0]?.emit('/work/shop/src/Other');
    vi.advanceTimersByTime(5000);
    expect(marked).not.toHaveBeenCalled();
  });

  it('stops watching removals with the folder and when disposed', () => {
    const { removals, changeFolders, subscription } = setup(['/work/shop']);

    changeFolders(['/work/shop']);
    expect(removals.filter((w) => !w.disposed)).toHaveLength(1);
    subscription.dispose();

    expect(removals.every((w) => w.disposed)).toBe(true);
  });

  it('stops everything when it is disposed', () => {
    const { watchers, marked, subscription, folderListeners } = setup();
    watchers[0]?.emit('/work/shop/a.cs');

    subscription.dispose();
    vi.advanceTimersByTime(5000);

    expect(watchers.every((w) => w.disposed)).toBe(true);
    expect(folderListeners.size).toBe(0);
    expect(marked).not.toHaveBeenCalled();
  });

  it('keeps no path: it asks the controller to mark, and gives it nothing', () => {
    const { watchers, marked } = setup();

    watchers[0]?.emit('/work/shop/src/Secret.OUTBOUNDLENS_CANARY.cs');
    vi.advanceTimersByTime(1000);

    expect(marked).toHaveBeenCalledWith();
    expect(JSON.stringify(marked.mock.calls)).not.toContain('CANARY');
  });
});
