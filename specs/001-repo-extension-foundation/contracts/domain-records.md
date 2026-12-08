# Contract: Domain Records v1.0 (schema-only in F0)

**Schemas** (in `src/contracts/schemas/`):

- `application.schema.json`
- `external-dependency.schema.json`
- `attribution.schema.json`
- `source-evidence.schema.json`
- `category.schema.json`
- `diagnostic.schema.json`

The field definitions, enums and validation rules are in [data-model.md](../data-model.md) §2.2–2.3. This document records the contract rules that the schemas must enforce and that the F0 tests prove.

## Rules

1. **Two node types only.** Only `Application` and `ExternalDependency` carry node identity. `Attribution` is the only relationship, and it always runs from an application to a dependency.
2. **No internal code graph.** No schema may define class, method, project-reference or package nodes, call edges, caller chains, execution paths, trigger context, execution frequency or runtime reachability. A conformance test scans every schema for forbidden property names (`callers`, `callees`, `callGraph`, `executionPath`, `reachable`, `runtime*`) and fails if any appear.
3. **Evidence is mandatory.** Every Application, ExternalDependency and Attribution carries at least one `SourceEvidence` entry (`minItems: 1`).
4. **Optional containing type and member.** `containingType` and `containingMember` on SourceEvidence are optional strings. Producers must omit them unless the value is reliably established.
5. **Explicit confidence and status.** `Confidence` is `confirmed`, `inferred` or `unresolved`. `Attribution.status` is `attributed`, `shared`, `unattributed` or `ambiguous`. `applicationId` is required when `status` is `attributed` and must be omitted otherwise (enforced with `if`/`then`).
6. **No secrets.**
   - `identity`, `maskedValue` and `configKeyPath` carry only masked or normalised values.
   - `environmentVariableRef` holds the variable *name* only, never its value.
   - `maskedValue` must match `^[^@]*$|\*{3,}`, which rejects unmasked URL userinfo. An invalid example containing a password must fail validation.
7. **Safe paths.** Every `filePath` is workspace-relative POSIX. Absolute paths, drive letters, backslashes and `..` segments are rejected.
8. **Versioning.** Each schema's `$id` has the form `urn:outboundlens:schema:<name>:v1`. Additive optional fields bump the minor protocol version. Removing or renaming a field, or making it required, bumps the major version.

## Conformance examples

`src/contracts/examples/valid/` holds at least one example per record, including an `ambiguous` application and a `shared` attribution.

`src/contracts/examples/invalid/` holds at least these cases:

- an attribution with `status: attributed` but no `applicationId`;
- evidence with an absolute path;
- evidence with a `..` segment;
- an unknown category;
- an extra property;
- `maskedValue` holding an unmasked credential.

Both the TypeScript tests (extension-unit) and the C# tests (analyzer-unit) run all examples.
