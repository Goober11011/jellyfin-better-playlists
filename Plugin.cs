using MediaBrowser.Common.Configuration;
using MediaBrowser.Common.Plugins;
using MediaBrowser.Model.Plugins;
using MediaBrowser.Model.Serialization;

namespace Jellyfin.Plugin.BetterPlaylists;

public class Plugin : BasePlugin<PluginConfiguration>, IHasWebPages
{
    public const string PluginGuid = "d4f3a8c1-7b2e-4c59-8a16-5e9b1c0d3f72";

    public Plugin(IApplicationPaths applicationPaths, IXmlSerializer xmlSerializer)
        : base(applicationPaths, xmlSerializer)
    {
    }

    public override string Name => "Better Playlists";

    public override Guid Id => Guid.Parse(PluginGuid);

    public override string Description => "Share playlists from the playlist page and get warned about duplicate songs.";

    public IEnumerable<PluginPageInfo> GetPages()
    {
        yield return new PluginPageInfo
        {
            Name = "betterplaylists",
            DisplayName = "Better Playlists",
            EmbeddedResourcePath = GetType().Namespace + ".Web.config.html",
            EnableInMainMenu = true,
            MenuSection = "server",
            MenuIcon = "queue_music"
        };
    }
}
