# Lifecycle fixture

A generator, not a checked-in tree. `generate.mjs` writes 50 projects of 25 small C# files each, plus a
project file and an `appsettings.json` per project: 1,350 files in all; the analysis reads them in about 10 seconds (9 to 34 s measured).
This is the "large repository" of the lifecycle spec (cancellation, responsiveness, file changes).
Every host name ends in `.invalid` and every credential is fake.

`.vscode-test.mjs` generates it under `.vscode-test/lifecycle-workspace` (git-ignored) before the
`extension-lifecycle` run. To write it elsewhere: `node tests/fixtures/lifecycle/generate.mjs <folder>`.
