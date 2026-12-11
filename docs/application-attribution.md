# Applications and their dependencies

After **OutboundLens: Scan Workspace** reads your [configuration](configuration-discovery.md) and [source code](source-discovery.md), it works out which projects are applications and which of the results belong to each one. It does this by reading project files as XML. Nothing in your repository is built, restored or run.

A dependency listed under an application was found in its files or libraries. It does not show that the application calls it.

## Reading the results

| Section                 | What is in it                                                           |
| ----------------------- | ----------------------------------------------------------------------- |
| Applications            | Each application, why it is one, and its dependencies with the evidence |
| Shared                  | Dependencies in a library that several projects use, but no application |
| Unattributed            | Dependencies that no application can be shown to have, with the reason  |
| Projects needing review | Projects whose settings do not show what they are, with the reason      |
| Not yet organised       | Results of a scan that is still running, or that stopped before the end |
| Problems                | Files that could not be analysed, and references that lead nowhere      |

The same destination used by two applications appears under both, with each application's own evidence. A destination that could not be resolved, such as an environment variable's name, is a separate dependency in each application, because the same name can hold a different value in each. [What each dependency is](dependency-classification.md) explains categories and what is grouped together.

## Which projects are applications

Only C# projects (`.csproj`) are looked at. Their own settings are read, along with the nearest `Directory.Build.props` and `Directory.Packages.props`. Project and folder names are never used. The first row that matches decides.

| A project that                                                                                       | Is                       |
| ---------------------------------------------------------------------------------------------------- | ------------------------ |
| cannot be read: broken XML, a document type declaration, over 5 MB, or nested over 64 levels         | Needing review           |
| is a test project ([the rule](configuration-discovery.md#files-that-are-skipped))                    | Not shown                |
| sets `IsRoslynComponent`, `PackAsTool` or `IsAspireHost`, or uses `Aspire.AppHost.Sdk`               | A tool                   |
| references `Aspire.Hosting.AppHost`, `BenchmarkDotNet`, `Nuke.Common`, `Cake.Frosting` or `Bullseye` | A tool                   |
| sets `IsRoslynComponent`, `PackAsTool` or `IsAspireHost` under a condition                           | Needing review           |
| sets `OutputType` under a condition or from a variable                                               | Needing review           |
| sets `AzureFunctionsVersion` under a condition, with no other sign of Azure Functions                | Needing review           |
| sets `AzureFunctionsVersion`, or references the Azure Functions SDK                                  | An Azure Functions app   |
| uses the web, Blazor WebAssembly or worker SDK but sets `OutputType` to `Library`                    | Needing review           |
| uses the web or Blazor WebAssembly SDK                                                               | A web application or API |
| uses the worker SDK                                                                                  | A worker service         |
| is a web project in the old format                                                                   | Needing review           |
| builds a `WinExe`, or an `Exe` using WPF, Windows Forms or MAUI                                      | A desktop application    |
| builds an `Exe`                                                                                      | A console application    |
| builds a `Library`                                                                                   | A library                |
| sets no `OutputType`, but imports a file that might                                                  | Needing review           |
| sets no `OutputType` and uses the basic or Razor SDK, or none                                        | A library                |
| is anything else                                                                                     | Needing review           |

An Azure Functions SDK package is `Microsoft.NET.Sdk.Functions` or `Microsoft.Azure.Functions.Worker.Sdk`. `Microsoft.Azure.Functions.Worker` counts only for a project that builds a program.

## Which application gets a result

A file belongs to:

- the project in the nearest folder above it that has a project file, if that folder has exactly one and it is C#;
- every project that names it in a `Compile`, `Content` or `None` item, including with wildcards.

An application gets everything in the files that belong to it. It also gets what is in the **source code** of a library it references with `ProjectReference`, directly or through other libraries. These are marked **Through** with the library's name.

It does not get:

- a library's **configuration files**, unless it includes them itself;
- anything through a package or a built DLL, even one made from a library in your repository;
- anything through a reference that has a condition, is marked as an analyzer, or does not bring the assembly.

## Why a dependency has no application

| Reason shown                                                        | Meaning                                                    |
| ------------------------------------------------------------------- | ---------------------------------------------------------- |
| Several projects share its folder.                                  | The nearest project folder has more than one project file  |
| No project contains this file.                                      | No project file is above it, and none includes it          |
| It belongs to a project that needs review.                          | See **Projects needing review**                            |
| It belongs to a tooling project.                                    | A build or developer tool                                  |
| It comes from a library's configuration file.                       | Libraries do not pass their configuration on               |
| Several projects use its library, but no application references it. | Listed under **Shared**                                    |
| Nothing runnable references its library.                            | No application reaches the library                         |
| The limit on relationships was reached.                             | A scan links applications to results at most 100,000 times |

## Limitations

- An application may be shown a dependency from a part of a library that it never uses.
- Conditions and variables in project files are not evaluated, so some projects that a build would settle are listed as needing review.
- An application is a project that declares itself one. OutboundLens cannot know whether it is deployed.
- You cannot correct a classification.
- A library used as a package or built DLL is not connected to the applications that use it.
- A file that a project removes from its build is still treated as that project's.
- An `OutputType` set in a file that `Directory.Build.props` imports is not seen, so such a project can be treated as a library without being listed for review.
- Results are kept only while VS Code is open.
