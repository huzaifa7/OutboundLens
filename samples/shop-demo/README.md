# Shop: a sample repository for OutboundLens

An invented online shop, for trying OutboundLens without using your own code. Every name and address is made up, and nothing here is meant to be run.

Open this folder (`samples/shop-demo`) in VS Code, run **OutboundLens: Open**, then **OutboundLens: Scan Workspace**.

| What to look for                                        | Where it comes from                                                                         |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Three applications                                      | `Shop.Api` (web API), `Shop.Worker` (worker service) and `Shop.Functions` (Azure Functions) |
| One dependency that two applications use                | The orders database, named by the API and the worker                                        |
| A dependency that comes through a library (dashed line) | The exchange-rate service, set up in `Shop.Common`                                          |
| An unresolved destination                               | The shipping service, whose address is not written in the repository                        |
| A project that needs review                             | `Shop.Reporting`, whose output type comes from a variable                                   |
