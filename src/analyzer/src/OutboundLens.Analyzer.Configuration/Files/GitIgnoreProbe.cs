using System.ComponentModel;
using System.Diagnostics;
using System.Text;

namespace OutboundLens.Analyzer.Configuration.Files;

/// <summary>
/// Asks Git which files it ignores (research R6). This is the only program the analyzer ever runs, with
/// the settings that would let a repository start another one turned off, and no shell. Only file paths
/// go in and come out.
/// </summary>
internal static class GitIgnoreProbe
{
    private static readonly TimeSpan _timeout = TimeSpan.FromSeconds(10);

    private static readonly UTF8Encoding _utf8 = new(encoderShouldEmitUTF8Identifier: false);

    /// <summary>
    /// Which of the paths, relative to <paramref name="folder"/>, Git ignores. Empty if that cannot be found
    /// out: no Git, not a repository, or no answer in time.
    /// </summary>
    public static IReadOnlySet<string> IgnoredFiles(string folder, IReadOnlyList<string> relativePaths, CancellationToken cancellationToken)
    {
        var none = new HashSet<string>(StringComparer.Ordinal);
        if (relativePaths.Count == 0)
        {
            return none;
        }

        var start = new ProcessStartInfo("git")
        {
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
        };
        foreach (var argument in (string[])["-C", folder, "-c", "core.fsmonitor=false", "-c", "core.hooksPath=", "check-ignore", "--stdin", "-z"])
        {
            start.ArgumentList.Add(argument);
        }

        try
        {
            using var process = Process.Start(start);
            return process is null ? none : Ask(process, relativePaths, cancellationToken) ?? none;
        }
        catch (Exception ex) when (ex is Win32Exception or IOException or InvalidOperationException)
        {
            return none;
        }
    }

    private static HashSet<string>? Ask(Process process, IReadOnlyList<string> relativePaths, CancellationToken cancellationToken)
    {
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        deadline.CancelAfter(_timeout);
        try
        {
            using var output = new MemoryStream();

            // Both outputs are drained while the paths are written, so neither side can block the other.
            var reading = process.StandardOutput.BaseStream.CopyToAsync(output, deadline.Token);
            var errors = process.StandardError.BaseStream.CopyToAsync(Stream.Null, deadline.Token);
            var input = _utf8.GetBytes(string.Concat(relativePaths.Select(path => path + '\0')));
            var writing = WriteAndCloseAsync(process.StandardInput.BaseStream, input, deadline.Token);

            Task.WhenAll(reading, errors, writing, process.WaitForExitAsync(deadline.Token)).GetAwaiter().GetResult();

            // 0: some are ignored. 1: none are. Anything else is a failure.
            return process.ExitCode == 0
                ? _utf8.GetString(output.ToArray()).Split('\0', StringSplitOptions.RemoveEmptyEntries).ToHashSet(StringComparer.Ordinal)
                : null;
        }
        catch (Exception ex) when (ex is OperationCanceledException or IOException)
        {
            cancellationToken.ThrowIfCancellationRequested();
            return null;
        }
        finally
        {
            if (!process.HasExited)
            {
                process.Kill(entireProcessTree: true);
            }
        }
    }

    private static async Task WriteAndCloseAsync(Stream stream, byte[] bytes, CancellationToken cancellationToken)
    {
        await using (stream.ConfigureAwait(false))
        {
            await stream.WriteAsync(bytes, cancellationToken).ConfigureAwait(false);
        }
    }
}
