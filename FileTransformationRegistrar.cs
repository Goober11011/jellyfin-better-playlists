using System.Reflection;
using System.Runtime.Loader;
using System.Text.Json.Serialization;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Newtonsoft.Json.Linq;

namespace Jellyfin.Plugin.BetterPlaylists;

/// <summary>Payload File Transformation hands to our callback.</summary>
public class PatchRequestPayload
{
    [JsonPropertyName("contents")]
    public string? Contents { get; set; }
}

/// <summary>Callback: adds our script tag to index.html.</summary>
public static class IndexTransform
{
    public static string Patch(PatchRequestPayload payload)
    {
        var html = payload.Contents ?? string.Empty;
        if (html.Contains("BetterPlaylists/client.js", StringComparison.Ordinal))
        {
            return html;
        }

        const string tag = "<script defer src=\"../BetterPlaylists/client.js?v=1\"></script>";
        var i = html.LastIndexOf("</body>", StringComparison.OrdinalIgnoreCase);
        return i >= 0 ? html.Insert(i, tag) : html + tag;
    }
}

/// <summary>Registers the transformation with the File Transformation plugin (found by reflection).</summary>
public class FileTransformationRegistrar : IHostedService
{
    private readonly ILogger<FileTransformationRegistrar> _logger;
    private CancellationTokenSource? _cts;

    public FileTransformationRegistrar(ILogger<FileTransformationRegistrar> logger)
    {
        _logger = logger;
    }

    public Task StartAsync(CancellationToken cancellationToken)
    {
        _cts = new CancellationTokenSource();
        var token = _cts.Token;

        // File Transformation may load after us, so retry for a few minutes.
        _ = Task.Run(async () =>
        {
            for (var i = 0; i < 36 && !token.IsCancellationRequested; i++)
            {
                if (TryRegister())
                {
                    return;
                }

                try
                {
                    await Task.Delay(5000, token).ConfigureAwait(false);
                }
                catch (OperationCanceledException)
                {
                    return;
                }
            }

            _logger.LogWarning("Better Playlists: File Transformation plugin not found; the playlist page additions will not load.");
        });

        return Task.CompletedTask;
    }

    public Task StopAsync(CancellationToken cancellationToken)
    {
        _cts?.Cancel();
        return Task.CompletedTask;
    }

    private bool TryRegister()
    {
        try
        {
            var ftAssembly = AssemblyLoadContext.All
                .SelectMany(c => c.Assemblies)
                .FirstOrDefault(a => a.FullName?.Contains(".FileTransformation", StringComparison.Ordinal) ?? false);
            if (ftAssembly == null)
            {
                return false;
            }

            var method = ftAssembly.GetType("Jellyfin.Plugin.FileTransformation.PluginInterface")
                ?.GetMethod("RegisterTransformation");
            if (method == null)
            {
                return false;
            }

            var payload = new JObject
            {
                ["id"] = Plugin.PluginGuid,
                ["fileNamePattern"] = @"^index\.html$",
                ["callbackAssembly"] = typeof(IndexTransform).Assembly.FullName,
                ["callbackClass"] = typeof(IndexTransform).FullName,
                ["callbackMethod"] = nameof(IndexTransform.Patch)
            };

            method.Invoke(null, new object?[] { payload });
            _logger.LogInformation("Better Playlists: registered with File Transformation.");
            return true;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Better Playlists: registering with File Transformation failed.");
            return false;
        }
    }
}
