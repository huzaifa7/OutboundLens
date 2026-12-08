namespace Shared.Library;

/// <summary>A queue endpoint; <see cref="Name"/> is the last path segment.</summary>
public sealed record QueueAddress(string Endpoint)
{
    public string Name => new Uri(Endpoint).AbsolutePath.Trim('/');
}
