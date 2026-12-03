# Better Playlists (Jellyfin 12.2+)
Requires the File Transformation plugin.
- Adds a Share button to playlist pages (owner sets who can edit via Jellyfin's own playlist sharing).
- Warns about duplicate songs when adding to a playlist, with Skip duplicates / Add anyway / Cancel.
Build: dotnet publish -c Release -o out
Install: copy out/Jellyfin.Plugin.BetterPlaylists.dll and meta.json into
/var/lib/jellyfin/plugins/Jellyfin.Plugin.BetterPlaylists_1.0.0.0/ then restart Jellyfin.
