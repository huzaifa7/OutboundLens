using OutboundLens.Analyzer.Core.Protocol;

namespace OutboundLens.Analyzer.Configuration;

/// <summary>The scan's diagnostics (data-model.md). Messages are fixed text.</summary>
internal static class ScanDiagnostics
{
    public const string FileMalformed = "scan.file_malformed";
    public const string FileUnreadable = "scan.file_unreadable";
    public const string FileTooLarge = "scan.file_too_large";
    public const string FileTooDeep = "scan.file_too_deep";
    public const string XmlDtdRejected = "scan.xml_dtd_rejected";
    public const string FolderUnreadable = "scan.folder_unreadable";
    public const string ResultLimitReached = "scan.result_limit_reached";
    public const string SourceSyntaxErrors = "scan.source_syntax_errors";
    public const string ProjectUnreadable = "scan.project_unreadable";
    public const string ProjectReferenceMissing = "scan.project_reference_missing";
    public const string AttributionLimitReached = "scan.attribution_limit_reached";

    private static readonly Dictionary<string, string> _messages = new(StringComparer.Ordinal)
    {
        [FileMalformed] = "The file could not be parsed, so it was not analysed. Fix its syntax and scan again.",
        [FileUnreadable] = "The file could not be read. Check its permissions and text encoding, and that no other program has locked it.",
        [FileTooLarge] = "The file is larger than 5 MB, so it was not analysed.",
        [FileTooDeep] = "The file is nested more than 64 levels deep, so it was not analysed.",
        [XmlDtdRejected] = "The XML file has a document type declaration, which is not allowed, so it was not analysed.",
        [FolderUnreadable] = "A folder could not be read, so nothing in it was analysed.",
        [ResultLimitReached] = "The scan stopped after 10,000 results. Open a smaller folder to see the rest.",
        [SourceSyntaxErrors] = "The file has syntax errors, so some references in it may be missing. Fix them and scan again.",
        [ProjectUnreadable] = "A project file could not be read, so the project could not be classified.",
        [AttributionLimitReached] = "The scan reached the limit of 100,000 links between applications and results, so the rest are listed as unattributed.",
        [ProjectReferenceMissing] = "A project refers to a project file that is not in the workspace, so the reference was ignored.",
    };

    /// <summary>The same problem as <see cref="FileTooDeep"/>, whose limit for source code is a different one.</summary>
    public static Diagnostic SourceTooDeep(int workspaceFolder, string filePath) =>
        Create(FileTooDeep, workspaceFolder, filePath) with
        {
            Message = "The code in the file is nested too deeply to analyse safely, so it was not analysed.",
        };

    public static Diagnostic Create(string code, int? workspaceFolder = null, string? filePath = null, int? line = null, int? column = null) => new()
    {
        Code = code,
        Severity = "warning",
        Message = _messages[code],
        Source = "analyzer",
        Location = string.IsNullOrEmpty(filePath) ? null : new SourceLocation { FilePath = filePath, Line = line, Column = column },
        WorkspaceFolder = workspaceFolder,
    };
}
