# Classification fixture

Sample input for dependency classification, identity and grouping. It is never built or restored: the
analyzer only reads it. Every host name ends in `.invalid` or is otherwise made up, and every secret is
fake. Secrets are written as `OUTBOUNDLENS_CANARY_…` and must appear nowhere in the output.

`expected-dependencies.json` lists the dependencies a scan must report, in order, each with the evidence
every application has for it. `(matched)` marks code matched to a setting by name.
