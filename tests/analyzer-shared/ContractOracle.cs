using System.Diagnostics;
using System.Text.Json;

namespace OutboundLens.Analyzer.Tests.Shared;

/// <summary>
/// Checks JSON documents against a contract schema by running scripts/validate-contract.ts, so the
/// C# and TypeScript sides are held to the same generated validators (no C# schema library).
/// </summary>
internal static class ContractOracle
{
    public sealed record Result(bool Valid, string Errors);

    public static IReadOnlyList<Result> Validate(string schema, IReadOnlyList<string> jsonLines)
    {
        var start = new ProcessStartInfo("node")
        {
            UseShellExecute = false,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            WorkingDirectory = RepoPaths.Root,
        };
        start.ArgumentList.Add(Path.Combine(RepoPaths.Root, "scripts", "validate-contract.ts"));
        start.ArgumentList.Add(schema);

        using var process = Process.Start(start) ?? throw new InvalidOperationException("node did not start");
        foreach (var line in jsonLines)
        {
            if (line.Contains('\n', StringComparison.Ordinal))
            {
                throw new ArgumentException("Each document must be a single line.", nameof(jsonLines));
            }

            process.StandardInput.Write(line);
            process.StandardInput.Write('\n');
        }

        process.StandardInput.Close();
        var stdoutTask = process.StandardOutput.ReadToEndAsync();
        var stderrTask = process.StandardError.ReadToEndAsync();
        if (!process.WaitForExit(60_000))
        {
            process.Kill(entireProcessTree: true);
            throw new TimeoutException("validate-contract did not finish within 60 s");
        }

        var stdout = stdoutTask.GetAwaiter().GetResult();
        if (process.ExitCode != 0)
        {
            throw new InvalidOperationException($"validate-contract exited {process.ExitCode}: {stderrTask.GetAwaiter().GetResult()}");
        }

        var results = stdout.Split('\n', StringSplitOptions.RemoveEmptyEntries)
            .Select(line =>
            {
                using var doc = JsonDocument.Parse(line);
                var valid = doc.RootElement.GetProperty("valid").GetBoolean();
                var errors = doc.RootElement.TryGetProperty("errors", out var e) ? e.GetRawText() : string.Empty;
                return new Result(valid, errors);
            })
            .ToList();

        if (results.Count != jsonLines.Count)
        {
            throw new InvalidOperationException($"Expected {jsonLines.Count} results, got {results.Count}");
        }

        return results;
    }
}
