using System.Text.RegularExpressions;
using OutboundLens.Analyzer.Configuration.Files;
using OutboundLens.Analyzer.Configuration.Masking;
using OutboundLens.Analyzer.Configuration.Parsing;
using OutboundLens.Analyzer.Configuration.Recognition;
using OutboundLens.Analyzer.Core.Protocol;
using OutboundLens.Analyzer.Core.Scanning;

namespace OutboundLens.Analyzer.Configuration;

/// <summary>
/// Finds external dependencies in the configuration files of the workspace folders. A file or folder that
/// cannot be analysed becomes a diagnostic and the scan goes on.
/// </summary>
public sealed class ConfigurationScanner : IConfigurationScanner
{
    private const int MaxFileBytes = 5 * 1024 * 1024;

    private const int MaxFindings = ScanLimits.MaxFindings;

    /// <summary>Half the longest gap allowed between progress reports (research R2).</summary>
    private static readonly TimeSpan _progressInterval = TimeSpan.FromMilliseconds(250);

    private readonly TimeProvider _time;

    public ConfigurationScanner()
        : this(TimeProvider.System)
    {
    }

    internal ConfigurationScanner(TimeProvider time) => _time = time;

    /// <summary>The state of one scan.</summary>
    private sealed class Run(IScanSink sink, long started)
    {
        public IScanSink Sink { get; } = sink;

        public int Directories { get; set; }

        public int Found { get; set; }

        public int Analysed { get; set; }

        public int Skipped { get; set; }

        public int Failed { get; set; }

        public int Findings { get; set; }

        /// <summary>Something other than a single file was left out.</summary>
        public bool Incomplete { get; set; }

        public bool LimitReached { get; set; }

        public long LastProgress { get; set; } = started;
    }

    public ScanSummary Scan(IReadOnlyList<string> workspaceFolders, IScanSink sink, CancellationToken cancellationToken)
    {
        var started = _time.GetTimestamp();
        var run = new Run(sink, started);

        for (var folder = 0; folder < workspaceFolders.Count && !run.LimitReached; folder++)
        {
            ScanFolder(workspaceFolders[folder], folder, run, cancellationToken);
        }

        return new ScanSummary
        {
            State = run.Incomplete || run.Skipped > 0 || run.Failed > 0 ? "partial" : "complete",
            ConfigFilesFound = run.Found,
            FilesAnalysed = run.Analysed,
            FilesSkipped = run.Skipped,
            FilesFailed = run.Failed,
            FindingCount = 0,
            DiagnosticCount = 0,
            DurationMs = (long)_time.GetElapsedTime(started).TotalMilliseconds,
        };
    }

    private void ScanFolder(string root, int folder, Run run, CancellationToken cancellationToken)
    {
        if (!Directory.Exists(root))
        {
            run.Incomplete = true;
            run.Sink.Add(ScanDiagnostics.Create(ScanDiagnostics.FolderUnreadable, folder));
            return;
        }

        var walk = WorkspaceWalker.Walk(
            root,
            () =>
            {
                run.Directories++;
                ReportIfDue(run);
            },
            cancellationToken);

        foreach (var directory in walk.UnreadableDirectories)
        {
            run.Incomplete = true;
            run.Sink.Add(ScanDiagnostics.Create(ScanDiagnostics.FolderUnreadable, folder, directory));
        }

        var ignored = GitIgnoreProbe.IgnoredFiles(root, [.. walk.Files.Select(f => f.RelativePath)], cancellationToken);
        foreach (var file in walk.Files)
        {
            cancellationToken.ThrowIfCancellationRequested();
            ScanFile(file, new FindingSource(folder, file.RelativePath, file.EnvironmentVariant, ignored.Contains(file.RelativePath)), run);
            if (run.LimitReached)
            {
                return;
            }

            ReportIfDue(run);
        }
    }

    private void ScanFile(ConfigFile file, FindingSource source, Run run)
    {
        var folder = source.WorkspaceFolder;
        IReadOnlyList<ConfigEntry>? entries;
        try
        {
            entries = Read(file);
        }
        catch (ConfigFileException ex)
        {
            run.Found++;
            Reject(file, folder, run, ex.Code, ex.Line, ex.Column);
            return;
        }
#pragma warning disable CA1031 // Whatever is wrong with one file, the others must still be analysed.
        catch (Exception)
#pragma warning restore CA1031
        {
            // Whether an unnamed XML file is configuration is only known once it has been read.
            if (file.Format != ConfigFormat.OtherXml)
            {
                run.Found++;
                Reject(file, folder, run, ScanDiagnostics.FileUnreadable);
            }

            return;
        }

        if (entries is null)
        {
            return;
        }

        run.Found++;
        try
        {
            if (Report(entries, source, run))
            {
                run.Analysed++;
            }
        }
        catch (RegexMatchTimeoutException)
        {
            Reject(file, folder, run, ScanDiagnostics.FileUnreadable);
        }
    }

    /// <summary>Sends the file's findings. False if the finding limit stopped it part way.</summary>
    private bool Report(IReadOnlyList<ConfigEntry> entries, FindingSource source, Run run)
    {
        foreach (var entry in entries)
        {
            var endpoints = ValueRecognizer.Recognize(entry);
            for (var index = 0; index < endpoints.Count; index++)
            {
                if (run.Findings == MaxFindings)
                {
                    run.LimitReached = true;
                    run.Incomplete = true;
                    run.Sink.Add(ScanDiagnostics.Create(ScanDiagnostics.ResultLimitReached));
                    return false;
                }

                run.Sink.Add(FindingFactory.Create(source, entry, endpoints[index], index));
                run.Findings++;
            }

            ReportIfDue(run);
        }

        return true;
    }

    /// <summary>The file's values, or null if it is not configuration.</summary>
    private static IReadOnlyList<ConfigEntry>? Read(ConfigFile file)
    {
        using var stream = new FileStream(file.FullPath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
        if (stream.Length > MaxFileBytes)
        {
            return file.Format == ConfigFormat.OtherXml ? null : throw new ConfigFileException(ScanDiagnostics.FileTooLarge);
        }

        var content = new byte[stream.Length];
        stream.ReadExactly(content);
        return file.Format == ConfigFormat.Json
            ? JsonConfigurationParser.Parse(content)
            : XmlConfigurationParser.Parse(content, file.Format == ConfigFormat.NamedXml);
    }

    /// <summary>Counts and reports a file that was not analysed: skipped if refused, failed if broken.</summary>
    private static void Reject(ConfigFile file, int folder, Run run, string code, int? line = null, int? column = null)
    {
        if (code is ScanDiagnostics.FileTooLarge or ScanDiagnostics.FileTooDeep or ScanDiagnostics.XmlDtdRejected)
        {
            run.Skipped++;
        }
        else
        {
            run.Failed++;
        }

        run.Sink.Add(ScanDiagnostics.Create(code, folder, file.RelativePath, line, column));
    }

    private void ReportIfDue(Run run)
    {
        if (_time.GetElapsedTime(run.LastProgress) < _progressInterval)
        {
            return;
        }

        run.LastProgress = _time.GetTimestamp();
        run.Sink.Report(new ScanProgress
        {
            DirectoriesVisited = run.Directories,
            FilesAnalysed = run.Analysed,
            FindingsSoFar = run.Findings,
        });
    }
}
