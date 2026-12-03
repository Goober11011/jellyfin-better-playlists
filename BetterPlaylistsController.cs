using MediaBrowser.Controller.Library;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Jellyfin.Plugin.BetterPlaylists;

[ApiController]
[Route("BetterPlaylists")]
public class BetterPlaylistsController : ControllerBase
{
    private readonly IUserManager _users;

    public BetterPlaylistsController(IUserManager users)
    {
        _users = users;
    }

    /// <summary>The browser script injected into the web client.</summary>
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

    /// <summary>Harmless request used when the user cancels an add.</summary>
    [HttpGet("Noop")]
    [AllowAnonymous]
    public ActionResult Noop() => NoContent();

    /// <summary>Usernames for the share dialog (any signed-in user).</summary>
    [HttpGet("Users")]
    [Authorize]
    public ActionResult UsersList()
    {
        var list = _users.Users
            .Select(u => new { id = u.Id, name = u.Username })
            .OrderBy(x => x.name)
            .ToList();
        return Ok(list);
    }
}
