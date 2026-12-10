using System.CodeDom.Compiler;

namespace Excluded;

public static class PartlyGenerated
{
    [GeneratedCode("tool", "1.0")]
    public const string GeneratedUrl = "https://excluded-generated-member.invalid/";

    public const string KeptUrl = "https://kept-beside-generated.invalid/";
}
