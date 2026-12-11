# Attribution fixture

Sample repository for application dependency attribution. Nothing here is built or run. It contains no
package references (fixture policy); cases that need a package are covered by unit tests.

Expected results are in `expected-attribution.json`.

Some files are here for what the dependency inspector has to say about code (Feature 6):

| File | Case |
|---|---|
| `src/Shop.Cli/Program.cs` | Top-level statements: no class or method; in the local function, a method and no class |
| `src/Shop.Cli/FeedClient.cs` | A field initialiser: a class and no method |
| `loose/LoosePayments.cs` | An address that applications use, also in code that belongs to none |
