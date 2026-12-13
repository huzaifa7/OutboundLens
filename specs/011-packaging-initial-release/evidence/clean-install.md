# Clean install

`npm run release:install -- --vsix artifacts/outboundlens-0.1.0.vsix --version <v>`

The package is installed by the editor's own command line into an empty extensions folder, profile and home folder, then used in a real editor.

## Results

| When | Operating system | VS Code | Theme | Result |
| --- | --- | --- | --- | --- |
| 2026-12-13 | Windows 11 | 1.149.1 (minimum) | Default Dark Modern | 27 of 27 steps passed |
| 2026-12-13 | Windows 11 | 1.150.0 (current stable) | Default Dark Modern | 27 of 27 steps passed |
| 2026-12-13 | Ubuntu (GitHub runner) | 1.149.1 (minimum) | Default Dark Modern | 27 of 27, and 27 of 27 with no network |
| 2026-12-13 | Ubuntu (GitHub runner) | 1.150.0 (current stable) | Default Dark Modern | 27 of 27, and 27 of 27 with no network |
| 2026-12-13 | Windows (GitHub runner) | 1.149.1 and 1.150.0 | Default Dark Modern | 27 of 27 on each |

The runner rows are [release-candidate run 49137747345](https://github.com/huzaifa7/OutboundLens/actions/runs/49137747345), on commit `642bf7f`: one package (`sha256 195d1361fd4fd758ad59fa2b8a73fa090764cce6e3e3727abfb856bec6b02395`, 4,205,357 bytes) built by the workflow and installed by all four jobs.

The first run ([49130004473](https://github.com/huzaifa7/OutboundLens/actions/runs/49130004473)) failed on Linux at the connection check (finding R-011). One step, opening evidence, has failed at times with VS Code 1.149.1 on Linux, in that first run and in a local container, and not in this run (finding R-012, open).

## Steps

The steps, with the network and diagnostic-output checks of User Story 5: install; open command; scan of the sample (3 applications, 9 dependencies); select a dependency and open the inspector; open a line of evidence in the editor; search; category filter; all of these again after installing over the first install; missing runtime (the message names .NET 10, `outboundLens.dotnetPath` and the requirements address, and no graph is drawn); a folder with no .NET files; a workspace with two folders; restricted mode (no commands, and the extension's page says why); uninstall; no process left running; no file in the sample changed.

The first runs used a package built before the clean-package changes of User Story 2, which still held PDB files. The last runs, on 2026-12-13, used the final package of this feature (`sha256 bbb6e59f34696c7ea06c1c9f80d325b168bf9b36821bdf94f911d9116988d3b3`, 4,199,204 bytes, built from the uncommitted tree): all 27 steps passed on both builds. The icon was redrawn afterwards, on 2026-12-13. The package with the new icon is 4,205,309 bytes, `sha256 0d04bed7a9afb217254f463452b3d31baf8c66eeff4a53527c9f6edeb039e8b4`, and passes `package:verify`; the clean install was not run again for it.

## What the first runs showed

None of these was a fault in the product.

- VS Code keeps trust decisions under the home folder (`.vscode-shared`), outside the profile. With the maintainer's own home folder, the "clean" editor already trusted the sample. The check now gives the editor a throwaway home folder.
- The editor restored the last session's split layout, which squeezed the panel until dependency nodes were off screen. The check now forgets the layout before each launch.

## Limits

- On the Windows machine of the first rows the editor ran elevated (Administrator).
- The runtime message gives the requirements address as text. The panel renders no links, by design since Feature 9, and that was not changed.
- Disabling the extension is not checked separately from uninstalling it (spec FR-011).
