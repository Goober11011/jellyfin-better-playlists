using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Jellyfin.Plugin.BetterPlaylists;

[ApiController]
[Route("BetterPlaylists")]
public class BetterPlaylistsController : ControllerBase
{
    [HttpGet("client.js")]
    [AllowAnonymous]
    public ActionResult ClientScript()
    {
        var asm = typeof(Plugin).Assembly;
        var name = asm.GetManifestResourceNames().FirstOrDefault(n => n.EndsWith("client.js", StringComparison.Ordinal));
        if (name == null)
        {
            return NotFound();
        }

        var stream = asm.GetManifestResourceStream(name);
        if (stream == null)
        {
            return NotFound();
        }

        Response.Headers["Cache-Control"] = "no-cache";
        return File(stream, "application/javascript");
    }

    [HttpGet("Noop")]
    [AllowAnonymous]
    public ActionResult Noop() => NoContent();

    [HttpGet("Status")]
    [Authorize]
    public ActionResult Status() => Ok(new
    {
        version = typeof(Plugin).Assembly.GetName().Version?.ToString(),
        ftFound = Diagnostics.FtFound,
        registered = Diagnostics.Registered,
        attempts = Diagnostics.Attempts,
        lastError = Diagnostics.LastError,
        transformCalls = Diagnostics.TransformCalls,
        lastTransformUtc = Diagnostics.LastTransformUtc,
        lastHadBody = Diagnostics.LastHadBody,
        lastInjected = Diagnostics.LastInjected
    });

    [HttpPost("Register")]
    [Authorize]
    public ActionResult Register()
    {
        Registration.TryRegister(Diagnostics.Logger);
        return Status();
    }
}
