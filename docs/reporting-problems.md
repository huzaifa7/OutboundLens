# Reporting a problem

## The diagnostic output

In VS Code, choose **View** then **Output**, and pick **OutboundLens** from the list. To get more detail, run **Developer: Set Log Level...**, choose **OutboundLens** and **Debug**, then repeat what went wrong.

It contains event names, request numbers, outcomes, counts, durations, the .NET version and, for a failure, a short code. It does not contain file contents, file paths, addresses, setting values or secrets ([what is logged](privacy.md#what-is-logged)).

## Before you share it

Read what you are about to paste. Remove anything that is private to you or your organisation:

- secrets: passwords, keys, tokens, connection strings and anything else that gives access. These are what OutboundLens masks, and masking [can miss some](configuration-discovery.md#what-masking-can-miss);
- host, database, account and project names that are not public;
- your user name, and file paths that include it;
- code from a repository you may not share.

Screenshots of the panel show destinations, file paths and project names, so check them the same way.

## Where to report

- A problem or a wrong result: open an issue in the [issue tracker](https://github.com/huzaifa7/OutboundLens/issues), using its form if one fits.
- A security problem: **do not open an issue.** Report it privately, as [the security policy](../SECURITY.md) describes.

## What to include

- The OutboundLens version (on its page in the Extensions view).
- The VS Code version and operating system (**Help** then **About**).
- The colour theme, if the problem is how something looks.
- What you did, what you expected and what happened, step by step.
- A small made-up example that shows the problem, if you can write one.
