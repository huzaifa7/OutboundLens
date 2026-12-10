namespace Excluded;

/// <summary>See https://excluded-xml-doc.invalid/ for the contract.</summary>
public class Noise
{
    // var url = "https://excluded-comment.invalid/";
    /* new HttpClient().GetAsync("https://excluded-block-comment.invalid/"); */
    public void Run(Action<string> log)
    {
        log("Help is at https://excluded-log-message.invalid/");
        throw new InvalidOperationException("https://excluded-exception-message.invalid/ did not answer");
    }
}
