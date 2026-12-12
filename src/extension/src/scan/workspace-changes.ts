import {
  isRelevantChange,
  isUnderExcludedDirectory,
  relativeTo,
  WATCH_PATTERN,
} from './change-filter.ts';

/** What a file system watcher gives back: stop listening. */
export interface Disposable {
  dispose(): void;
}
export type FileWatcher = Disposable;

export interface WorkspaceChangesDeps {
  /** The folders open now. */
  folders: () => readonly { path: string }[];
  /** Watches `pattern` inside a folder and calls `onEvent` with the path of each file created, changed or deleted. */
  watch: (folderPath: string, pattern: string, onEvent: (path: string) => void) => FileWatcher;
  /**
   * Watches a folder for anything being deleted or moved away, of any kind, and calls `onEvent` with its path.
   * A folder that has gone is reported as itself, not as the files in it, which `watch` would never hear.
   */
  watchRemovals: (folderPath: string, onEvent: (path: string) => void) => FileWatcher;
  /** Whether the held results point at this path, or at anything inside it (inside the folder with this index). */
  resultsUse: (folderIndex: number, relativePath: string) => boolean;
  /** Listens for folders being added to or removed from the workspace. */
  onFoldersChanged: (listener: () => void) => Disposable;
  /** Told, with nothing else, that the results may be out of date. */
  markOutOfDate: () => void;
  /** Stops a running scan: asked when the last folder is closed (FR-013). */
  stopScan: () => void;
}

/** One change or a thousand within this time make one mark; the notice is due within 5 s (SC-007). */
const COALESCE_MS = 1000;

/**
 * Watches the open folders for changes to the files the scan reads, and says only that the results
 * may be out of date. It starts no scan (FR-003). A path is turned into a yes or no where it arrives:
 * none is kept, logged or passed on (Constitution III).
 */
export function watchWorkspaceChanges(deps: WorkspaceChangesDeps): Disposable {
  let watchers: FileWatcher[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;

  const mark = (): void => {
    timer = undefined;
    if (!disposed) deps.markOutOfDate();
  };
  const scheduleMark = (): void => {
    timer ??= setTimeout(mark, COALESCE_MS);
  };

  const watchFolders = (): void => {
    for (const watcher of watchers) watcher.dispose();
    watchers = deps.folders().flatMap((folder, index) => {
      let live = true;
      const watcher = deps.watch(folder.path, WATCH_PATTERN, (path) => {
        if (!live || disposed) return;
        const inside = relativeTo(folder.path, path);
        if (inside !== undefined && isRelevantChange(inside)) scheduleMark();
      });
      const removals = deps.watchRemovals(folder.path, (path) => {
        if (!live || disposed) return;
        const inside = relativeTo(folder.path, path);
        if (inside === undefined || isUnderExcludedDirectory(inside)) return;
        if (deps.resultsUse(index, inside)) scheduleMark();
      });
      return [
        {
          dispose: () => {
            live = false;
            watcher.dispose();
            removals.dispose();
          },
        },
      ];
    });
  };

  watchFolders();
  const folderChanges = deps.onFoldersChanged(() => {
    if (disposed) return;
    watchFolders();
    if (deps.folders().length === 0) deps.stopScan();
    // The results describe folders that are no longer the workspace (FR-024).
    deps.markOutOfDate();
  });

  return {
    dispose: () => {
      disposed = true;
      clearTimeout(timer);
      folderChanges.dispose();
      for (const watcher of watchers) watcher.dispose();
      watchers = [];
    },
  };
}
