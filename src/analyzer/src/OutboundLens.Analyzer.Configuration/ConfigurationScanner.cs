using System.Diagnostics;
using OutboundLens.Analyzer.Configuration.Files;
using OutboundLens.Analyzer.Configuration.Masking;
using OutboundLens.Analyzer.Configuration.Parsing;
using OutboundLens.Analyzer.Configuration.Recognition;
using OutboundLens.Analyzer.Core.Protocol;
using OutboundLens.Analyzer.Core.Scanning;

namespace OutboundLens.Analyzer.Configuration;

/// <summary>Finds external dependencies in the configuration files of the workspace folders.</summary>
public sealed class ConfigurationScanner : IConfigurationScanner
{
    private static readonly TimeSpan _progressInterval = TimeSpan.FromMilliseconds(250);

    private sealed class Counts
    {
        public int Directories;
        public int Found;
        public int Analysed;
        public int Skipped { get; set; }
        public int Failed;
        public int Findings;
        public bool Incomplete;
        public long LastProgress = Stopwatch.GetTimestamp();
    }

    public ScanSummary Scan(IReadOnlyList<string> workspaceFolders, IScanSink sink, CancellationToken cancellationToken)
    {
        var started = Stopwatch.GetTimestamp();
        var counts = new Counts();

        for (var folder = 0; folder < workspaceFolders.Count; folder++)
        {
            ScanFolder(workspaceFolders[folder], folder, sink, counts, cancellationToken);
        }

        return new ScanSummary
        {
            State = counts.Incomplete || counts.Skipped > 0 || counts.Failed > 0 ? "partial" : "complete",
            ConfigFilesFound = counts.Found,
            FilesAnalysed = counts.Analysed,
            FilesSkipped = counts.Skipped,
            FilesFailed = counts.Failed,
            FindingCount = 0,
            DiagnosticCount = 0,
            DurationMs = (long)Stopwatch.GetElapsedTime(started).TotalMilliseconds,
        };
    }

    private static void ScanFolder(string root, int folder, IScanSink sink, Counts counts, CancellationToken cancellationToken)
    {
        if (!Directory.Exists(root))
        {
            counts.Incomplete = true;
            sink.Add(ScanDiagnostics.Create(ScanDiagnostics.FolderUnreadable, folder));
            return;
        }

        var walk = WorkspaceWalker.Walk(
            root,
            () =>
            {
                counts.Directories++;
                ReportIfDue(sink, counts);
            },
            cancellationToken);

        foreach (var directory in walk.UnreadableDirectories)
        {
            counts.Incomplete = true;
            sink.Add(ScanDiagnostics.Create(ScanDiagnostics.FolderUnreadable, folder, directory));
        }

        foreach (var file in walk.Files)
        {
            cancellationToken.ThrowIfCancellationRequested();
            ScanFile(file, folder, sink, counts);
            ReportIfDue(sink, counts);
        }
    }

    private static void ScanFile(ConfigFile file, int folder, IScanSink sink, Counts counts)
    {
        IReadOnlyList<ConfigEntry>? entries;
        try
        {
            var content = File.ReadAllBytes(file.FullPath);
            entries = file.Format == ConfigFormat.Json
                ? JsonConfigurationParser.Parse(content)
                : XmlConfigurationParser.Parse(content, file.Format == ConfigFormat.NamedXml);
        }
        catch (ConfigFileException ex)
        {
            counts.Found++;
            counts.Failed++;
            sink.Add(ScanDiagnostics.Create(ex.Code, folder, file.RelativePath, ex.Line, ex.Column));
            return;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            // Whether an unnamed XML file is configuration is only known once it has been read.
            if (file.Format != ConfigFormat.OtherXml)
            {
                counts.Found++;
                counts.Failed++;
                sink.Add(ScanDiagnostics.Create(ScanDiagnostics.FileUnreadable, folder, file.RelativePath));
            }

            return;
        }

        if (entries is null)
        {
            return;
        }

        counts.Found++;
        var source = new FindingSource(folder, file.RelativePath, file.EnvironmentVariant, IsGitIgnored: false);
        foreach (var entry in entries)
        {
            var endpoints = ValueRecognizer.Recognize(entry);
            for (var index = 0; index < endpoints.Count; index++)
            {
                sink.Add(FindingFactory.Create(source, entry, endpoints[index], index));
                counts.Findings++;
            }
        }

        counts.Analysed++;
    }

    private static void ReportIfDue(IScanSink sink, Counts counts)
    {
        if (Stopwatch.GetElapsedTime(counts.LastProgress) < _progressInterval)
        {
            return;
        }

        counts.LastProgress = Stopwatch.GetTimestamp();
        sink.Report(new ScanProgress
        {
            DirectoriesVisited = counts.Directories,
            FilesAnalysed = counts.Analysed,
            FindingsSoFar = counts.Findings,
        });
    }
}
