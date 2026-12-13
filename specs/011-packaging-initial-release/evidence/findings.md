# Findings

Anything a check showed to be wrong, written down when it was found.

| ID | Severity | Where it came from | What | Outcome |
| --- | --- | --- | --- | --- |
| R-001 | high | research R1 and R2 | The analyzer DLLs and PDB files in the package carry the build machine's absolute path, with the user name, and the PDB files ship | Fixed: `PathMap` and `ContinuousIntegrationBuild` for the analyzer, PDB files left out, and the package check scans every entry ([reproducibility.md](reproducibility.md)) |
| R-002 | medium | first `npm run package:verify` of the new check | The PDB files still shipped: a later `!dist/analyzer/**` in `.vscodeignore` overrode the line that excluded them | Fixed: the analyzer files are allowed by type (`*.dll`, `*.json`); the package check fails on a `*.pdb` |
| R-003 | low | same run | The machine-path scan reported the user name inside the longer public repository owner's name | Fixed, test first: the name matches as a whole word |
| R-004 | low | first `npm run package` with notices | `react-compiler-runtime` ships no licence file, so no notice could be written | Fixed, test first: for an MIT package the copyright line of its own source is given with the MIT terms; without one, packaging still fails |
| R-005 | low | `DocumentationDriftTests` (T034) | `source-discovery.md` named no types or members, so its list could not be checked and a user could not tell which calls are found | Page corrected: a types and members table |
| R-006 | low | `DocumentationDriftTests` (T034) | `configuration-discovery.md` named test packages loosely ("xUnit", "MSTest"), which are not the package names that are matched | Page corrected to the exact package names |
| R-007 | low | reading `README.md` (T038) | The status line still said Feature 5 | Corrected |
| R-008 | low | first network step of `release:install` (T050) | VS Code itself connects to `main.vscode-cdn.net` at startup, with or without OutboundLens, so "no connection from the editor's processes" could not be observed as written | The host is made unresolvable for the editor's own network stack in the check; the rule is unchanged ([network-inspection.md](network-inspection.md)) |
| R-009 | medium | final editor pass (T070) | `editor-pass.ts` printed an empty tab walk and still said OK: the keys had gone to the editor around the panel, in one of four themes on 1.150.0 and three on 1.149.1 | The pass gives the panel the keyboard with a click and tries again, and fails on an empty walk; all eight runs then walked the panel |
| R-010 | low | `npm test` (T068) | The end-to-end test of hostile content failed twice while deleting its own copied folder (`ENOTEMPTY`): something on Windows holds it for a moment. The same delete outside the test succeeds | The test's cleanup retries; which process held the folder was not identified |

For the drift check (T031), read accessors were added with no change of behaviour: `WorkspaceWalker.ExcludedDirectoryNames` and `GeneratedNameMarkers`, `TestProjectDetector.TestPackages`, `SourceSelection.TestDirectoryNames`, `TestDirectorySuffixes` and `GeneratedSuffixes`, and `Signals.NamedDeclarations`.
