using System.Reflection;
using System.Runtime.Loader;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Newtonsoft.Json.Linq;

namespace Jellyfin.Plugin.BetterPlaylists;

/// <summary>Runtime state shown on the plugin's status page.</summary>
public static class Diagnostics
{
    public static bool FtFound { get; set; }
    public static bool Registered { get; set; }
    public static int Attempts { get; set; }
    public static string? LastError { get; set; }
    public static int TransformCalls { get; set; }
    public static DateTime? LastTransformUtc { get; set; }
    public static bool LastHadBody { get; set; }
    public static bool LastInjected { get; set; }
    public static ILogger? Logger { get; set; }
}

/// <summary>Callback File Transformation runs on index.html: adds our script tag.</summary>
public static class IndexTransform
{
    public static string Patch(object payload)
    {
        Diagnostics.TransformCalls++;
        Diagnostics.LastTransformUtc = DateTime.UtcNow;
        Diagnostics.Logger?.LogInformation("Better Playlists: index.html transform invoked.");

        var html = ExtractContents(payload) ?? string.Empty;
        Diagnostics.LastHadBody = html.Contains("</body>", StringComparison.OrdinalIgnoreCase);

        if (html.Contains("BetterPlaylists/client.js", StringComparison.Ordinal))
        {
            Diagnostics.LastInjected = true;
            return html;
        }

        const string tag = "<script defer src=\"../BetterPlaylists/client.js?v=2\"></script>";
        var i = html.LastIndexOf("</body>", StringComparison.OrdinalIgnoreCase);
        if (i < 0)
        {
            Diagnostics.LastInjected = false;
            Diagnostics.Logger?.LogWarning("Better Playlists: no </body> tag found in the page it was given; nothing injected.");
            return html;
        }

        Diagnostics.LastInjected = true;
        return html.Insert(i, tag);
    }

    private static string? ExtractContents(object? payload)
    {
        if (payload == null)
        {
            return null;
        }

        if (payload is string s)
        {
            return s;
        }

        if (payload is JObject jo)
        {
            return (jo["contents"] ?? jo["Contents"])?.ToString();
        }

        var prop = payload.GetType().GetProperty(
            "contents",
            BindingFlags.Public | BindingFlags.Instance | BindingFlags.IgnoreCase);
        return prop?.GetValue(payload)?.ToString();
    }
}

public static class Registration
{
    public static bool TryRegister(ILogger? logger)
    {
        Diagnostics.Attempts++;
        try
        {
            var ft = AssemblyLoadContext.All
                .SelectMany(c => c.Assemblies)
                .FirstOrDefault(a => a.FullName?.Contains(".FileTransformation", StringComparison.Ordinal) ?? false);
            Diagnostics.FtFound = ft != null;
            if (ft == null)
            {
                Diagnostics.LastError = "File Transformation plugin not found (is it installed and enabled?).";
                return false;
            }

            var method = ft.GetType("Jellyfin.Plugin.FileTransformation.PluginInterface")
                ?.GetMethod("RegisterTransformation");
            if (method == null)
            {
                Diagnostics.LastError = "File Transformation found, but its RegisterTransformation method was not.";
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
            Diagnostics.Registered = true;
            Diagnostics.LastError = null;
            logger?.LogInformation("Better Playlists: registered index.html transformation with File Transformation.");
            return true;
        }
        catch (Exception ex)
        {
            Diagnostics.LastError = ex.InnerException?.Message ?? ex.Message;
            logger?.LogError(ex, "Better Playlists: registering with File Transformation failed.");
            return false;
        }
    }
}

/// <summary>Registers at startup, retrying because File Transformation may load after us.</summary>
public class FileTransformationRegistrar : IHostedService
{
    private readonly ILogger<FileTransformationRegistrar> _logger;
    private CancellationTokenSource? _cts;

    public FileTransformationRegistrar(ILogger<FileTransformationRegistrar> logger)
    {
        _logger = logger;
        Diagnostics.Logger = logger;
    }

    public Task StartAsync(CancellationToken cancellationToken)
    {
        _cts = new CancellationTokenSource();
        var token = _cts.Token;
        _ = Task.Run(async () =>
        {
            for (var i = 0; i < 36 && !token.IsCancellationRequested; i++)
            {
                if (Registration.TryRegister(_logger))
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

            _logger.LogWarning("Better Playlists: gave up registering. {Error}", Diagnostics.LastError);
        });
        return Task.CompletedTask;
    }

    public Task StopAsync(CancellationToken cancellationToken)
    {
        _cts?.Cancel();
        return Task.CompletedTask;
    }
}
