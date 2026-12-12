# Fixture: hostile

A small repository whose settings keys and values, source strings, project names and folder names carry
the strings of the hostile corpus (`tests/security/hostile-corpus.ts`) that are legal in file contents
and file names. File and folder names use only the characters the operating systems allow, so a name
cannot hold `<`, `>`, `"`, `|`, `*` or `?` here (they are not allowed on Windows); those appear in
file contents instead. The addresses end in `.invalid`. Nothing here is a real secret; the one
planted secret is the standard canary.

Used by the end-to-end case in `tests/extension-e2e/walking-skeleton.test.ts` (Feature 9, spec FR-007).
