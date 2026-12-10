using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.Text;

namespace OutboundLens.Analyzer.Source.Analysis;

/// <summary>
/// Refuses code nested too deeply to analyse (research R10). Compiling recurses down the code, and a stack
/// overflow cannot be caught: it ends the whole process. Parts of the C# parser, and even of its lexer,
/// recurse without a limit, so text is checked before it reaches them, and the tree again afterwards.
/// </summary>
internal static class NestingGuard
{
    private const int MaxDepth = 400;

    private const int MaxConditionalDirectives = 100;

    /// <summary>Whether the text is safe to hand to the parser.</summary>
    public static bool CanParse(SourceText text, CancellationToken cancellationToken)
    {
        var code = text.ToString();
        return IsSafeToLex(code, cancellationToken) && IsSafeToParse(code, cancellationToken);
    }

    /// <summary>Whether the parsed tree is shallow enough to bind. Measured with a stack of its own.</summary>
    public static bool CanBind(SyntaxTree tree, CancellationToken cancellationToken)
    {
        var pending = new Stack<(SyntaxNode Node, int Depth)>();
        pending.Push((tree.GetRoot(cancellationToken), 1));
        while (pending.TryPop(out var current))
        {
            if (current.Depth > MaxDepth)
            {
                return false;
            }

            foreach (var child in current.Node.ChildNodes())
            {
                pending.Push((child, current.Depth + 1));
            }
        }

        return true;
    }

    /// <summary>
    /// The lexer recurses into interpolated strings inside one another, which open a brace each, and into
    /// conditional directives. This counts characters, so it also counts those in strings and comments;
    /// ordinary code never leaves hundreds of braces open.
    /// </summary>
    private static bool IsSafeToLex(string code, CancellationToken cancellationToken)
    {
        var braces = 0;
        var conditionals = 0;
        foreach (var line in code.AsSpan().EnumerateLines())
        {
            cancellationToken.ThrowIfCancellationRequested();
            var directive = line.TrimStart();
            if (directive.StartsWith("#"))
            {
                directive = directive[1..].TrimStart();
                if (directive.StartsWith("if"))
                {
                    conditionals++;
                }
                else if (directive.StartsWith("endif"))
                {
                    conditionals = Math.Max(0, conditionals - 1);
                }

                // The condition of a directive is parsed by recursion too.
                if (conditionals > MaxConditionalDirectives || directive.Count('(') + directive.Count('!') > MaxConditionalDirectives)
                {
                    return false;
                }
            }

            foreach (var character in line)
            {
                if (character == '{' && ++braces > MaxDepth)
                {
                    return false;
                }

                if (character == '}' && braces > 0)
                {
                    braces--;
                }
            }
        }

        return true;
    }

    /// <summary>Types, collections and patterns nest by brackets, angle brackets or a run of <c>not</c>.</summary>
    private static bool IsSafeToParse(string code, CancellationToken cancellationToken)
    {
        var brackets = 0;
        var angles = 0;
        var negations = 0;
        foreach (var token in SyntaxFactory.ParseTokens(code))
        {
            cancellationToken.ThrowIfCancellationRequested();
            switch (token.Kind())
            {
                case SyntaxKind.OpenParenToken or SyntaxKind.OpenBracketToken:
                    brackets++;
                    break;
                case SyntaxKind.OpenBraceToken:
                    brackets++;
                    angles = 0;
                    break;
                case SyntaxKind.CloseParenToken or SyntaxKind.CloseBracketToken:
                    brackets = Math.Max(0, brackets - 1);
                    break;
                case SyntaxKind.CloseBraceToken:
                    brackets = Math.Max(0, brackets - 1);
                    angles = 0;
                    break;
                case SyntaxKind.SemicolonToken:
                    // A less-than sign is never closed, so only those of one statement are counted.
                    angles = 0;
                    break;
                case SyntaxKind.LessThanToken:
                    angles++;
                    break;
                case SyntaxKind.GreaterThanToken:
                    angles = Math.Max(0, angles - 1);
                    break;
            }

            negations = token.ValueText == "not" ? negations + 1 : 0;
            if (brackets > MaxDepth || angles > MaxDepth || negations > MaxDepth)
            {
                return false;
            }
        }

        return true;
    }
}
