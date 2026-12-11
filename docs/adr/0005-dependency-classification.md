# ADR 0005: Dependency classification, identity and grouping

- **Status:** Accepted
- **Date:** 2026-12-11
- **Feature:** F4, Dependency classification, identity and grouping ([plan](../../specs/005-dependency-classification/plan.md))

## Context

Feature 3 says which application has each result, but a destination written in a settings file and used in code appears twice, nothing says what kind of thing it is, and identifiers are not something a graph can rely on from one scan to the next.

## Decision

Protocol 1.4 gives each dependency a category, an optional product and a status, and lets a relationship say that it was matched by setting name ([contract](../../specs/005-dependency-classification/contracts/analyzer-dependency-protocol.md)). The major version stays 1.

| Earlier decision                                                          | Change                                        | Reason                                          |
| ------------------------------------------------------------------------- | --------------------------------------------- | ----------------------------------------------- |
| Configuration and source dependencies are separate (F2 FR-019, F3 FR-017) | Grouped by one identity                       | One destination is one dependency (FR-010)      |
| Confirmed and inferred are separate groups (F2 FR-017)                    | One dependency                                | They are the same destination (FR-012)          |
| Code is never matched to configuration (F2 FR-012)                        | Matched by setting name within an application | Otherwise the two halves never meet (FR-013a)   |
| Source findings carry `groupKey`                                          | Removed                                       | Grouping now needs both scans and the ownership |
| A setting read through a section is named by its last part (F2)           | Whole key path, or no name                    | The partial name is wrong (FR-013a)             |
| A finding with an unnamed reference stands alone (F3 FR-017a)             | Grouped with others in the same place         | Identifiers must not depend on lines (FR-013b)  |
| `ExternalDependency` has `origin` and `unresolved`                        | Replaced by `status`; `product` added         | A dependency can have both origins              |

Related choices:

- **In the attribution library.** Matching by setting name has to know which application has each finding, so grouping runs after ownership.
- **Only masked text is used.** Destinations, categories, products and identifiers are computed from what the results show, so none of them can reveal or help guess a hidden value.
- **An ordered rule table** decides a finding's category, and one table lists the cloud hosts and products ([rules](../../specs/005-dependency-classification/contracts/classification-rules.md)). Nothing is looked up.
- **Identifiers are hashes of the identity:** the first 16 bytes of SHA-256. No line, count or absolute path goes in.
- **A match is labelled, not resolved.** A matched read keeps its unresolved status, and the view says that another source may override the setting.

## Consequences

- Dependencies reported by earlier versions have different identifiers. None were saved, so nothing has to be migrated.
- Some things a person would call one dependency stay two (another host name, a longer path), and some they would call two are one (destinations differing only in hidden parts). [The user documentation](../dependency-classification.md#limitations) lists them.
- The cloud host list needs updating as providers add services. A host not in it is classified from other evidence.
- Features 5 and 6 can use the identifiers to keep a selection across scans.
