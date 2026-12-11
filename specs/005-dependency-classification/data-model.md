# Data Model: Dependency Classification, Identity and Grouping

All records are held in memory for the session. Only what changes from [Feature 3](../004-application-attribution/data-model.md) is listed.

## ExternalDependency (changed)

Schema `external-dependency.schema.json`.

| Field | Type | Rules |
|---|---|---|
| id | 32 hex | [rules](contracts/classification-rules.md) §6 |
| category | `http-api` \| `database` \| `messaging` \| `cache` \| `storage` \| `other` | Rules §1, with FR-004. `other` is shown as "Other / Unclassified" |
| product | optional product id | Rules §2. The Webview maps it to fixed text |
| status | `confirmed` \| `inferred` \| `unresolved` | Rules §4 |

Removed: `origin` (a dependency can now have both; each piece of evidence has its own) and `unresolved` (now a status).

Product ids: `sql-server`, `azure-sql`, `postgresql`, `azure-postgresql`, `mysql`, `azure-mysql`, `oracle`, `mongodb`, `mongodb-atlas`, `cosmos-db`, `redis`, `azure-redis`, `rabbitmq`, `azure-service-bus`, `azure-event-hubs`, `kafka`, `amazon-sqs`, `azure-blob`, `azure-queue`, `azure-table`, `azure-files`, `amazon-s3`.

Label and masked value come from the dependency's first finding that is not matched by setting name.

## Attribution (changed)

| Field | Type | Rules |
|---|---|---|
| matchedBySettingName | optional, `true` | Present when these findings are on the dependency because of rules §5 |

A record is now also split by this flag.

## SourceFinding (changed)

`groupKey` is removed (research R8). `reference.name` of a configuration key is now the whole key path, or absent (rules §9). No other wire change.

## Application, ReviewProject, Unassigned, ConfigurationFinding, ScanSummary

Unchanged.

## Invariants (tested)

- Every finding of a completed scan is in at least one Attribution record or exactly one Unassigned record, never both.
- Within one application, a finding is on exactly one dependency, unless its records are matched by setting name.
- A matched record's findings are source findings with status `unresolved`, and the same application has a configuration finding on that dependency.
- Every dependency has at least one finding that is not matched.
- No two dependencies have the same id.

## Analyzer-internal (never serialised)

| Record | Content |
|---|---|
| Destination | protocol, host, port, resource, from masked text |
| Place | For a finding with no destination or reference name: its file and key path, or file, class, member and pattern |
| Candidate | A finding with its destination or reference set, its own category and product |
