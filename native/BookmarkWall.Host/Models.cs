using System;
using System.Collections.Generic;
using Newtonsoft.Json;

namespace BookmarkWall.Host
{
    internal sealed class WidgetSettings
    {
        [JsonProperty("enabled")] public bool Enabled { get; set; }
        [JsonProperty("alwaysOnTop")] public bool AlwaysOnTop { get; set; } = true;
        [JsonProperty("opacity")] public double Opacity { get; set; } = 0.94;
        [JsonProperty("mode")] public string Mode { get; set; } = "pinned";
        [JsonProperty("display")] public string Display { get; set; } = "expanded";
        [JsonProperty("collapsedStyle")] public string CollapsedStyle { get; set; } = "capsule";
        [JsonProperty("defaultView")] public string DefaultView { get; set; } = "pinned";
        [JsonProperty("iconSize")] public string IconSize { get; set; } = "medium";
        [JsonProperty("theme")] public string Theme { get; set; } = "system";
    }

    internal sealed class SystemSettings
    {
        [JsonProperty("hotkey")] public string Hotkey { get; set; } = "Control+Alt+B";
        [JsonProperty("quickHotkey")] public string QuickHotkey { get; set; } = "Control+Alt+K";
        [JsonProperty("widgetHotkey")] public string WidgetHotkey { get; set; } = "Control+Alt+Shift+W";
        [JsonProperty("startAtLogin")] public bool StartAtLogin { get; set; }
        [JsonProperty("closeToTray")] public bool CloseToTray { get; set; } = true;
    }

    internal sealed class SourceSettings
    {
        [JsonProperty("overrides")] public Dictionary<string, bool> Overrides { get; set; } = new Dictionary<string, bool>();
        [JsonProperty("custom")] public List<CustomSource> Custom { get; set; } = new List<CustomSource>();
    }

    internal sealed class CustomSource
    {
        [JsonProperty("id")] public string Id { get; set; }
        [JsonProperty("label")] public string Label { get; set; }
        [JsonProperty("path")] public string Path { get; set; }
        [JsonProperty("enabled")] public bool Enabled { get; set; } = true;
    }

    internal sealed class HostSettings
    {
        [JsonProperty("theme")] public string Theme { get; set; } = "system";
        [JsonProperty("widget")] public WidgetSettings Widget { get; set; } = new WidgetSettings();
        [JsonProperty("system")] public SystemSettings System { get; set; } = new SystemSettings();
        [JsonProperty("sources")] public SourceSettings Sources { get; set; } = new SourceSettings();

        public static HostSettings Load(string file)
        {
            var raw = JsonFile.Read<HostSettings>(file) ?? new HostSettings();
            raw.Widget = raw.Widget ?? new WidgetSettings();
            raw.System = raw.System ?? new SystemSettings();
            raw.Sources = raw.Sources ?? new SourceSettings();
            raw.Sources.Overrides = raw.Sources.Overrides ?? new Dictionary<string, bool>();
            raw.Sources.Custom = raw.Sources.Custom ?? new List<CustomSource>();
            if (raw.Widget.DefaultView != "recent" && raw.Widget.DefaultView != "all") raw.Widget.DefaultView = "pinned";
            if (raw.Widget.Display != "collapsed") raw.Widget.Display = "expanded";
            if (raw.Widget.CollapsedStyle != "icon") raw.Widget.CollapsedStyle = "capsule";
            if (raw.Widget.IconSize != "small" && raw.Widget.IconSize != "large") raw.Widget.IconSize = "medium";
            if (raw.Widget.Theme != "dark" && raw.Widget.Theme != "light" && raw.Widget.Theme != "warm" && raw.Widget.Theme != "cool" && raw.Widget.Theme != "paper") raw.Widget.Theme = "system";
            raw.Widget.Opacity = Math.Max(0.6, Math.Min(1, raw.Widget.Opacity));
            return raw;
        }
    }

    internal sealed class LocalMeta
    {
        [JsonProperty("tags")] public List<string> Tags { get; set; } = new List<string>();
        [JsonProperty("note")] public string Note { get; set; } = "";
        [JsonProperty("pinned")] public bool Pinned { get; set; }
        [JsonProperty("hidden")] public bool Hidden { get; set; }
        [JsonProperty("openCount")] public int OpenCount { get; set; }
        [JsonProperty("lastOpenedAt")] public string LastOpenedAt { get; set; }
        [JsonProperty("icon")] public string Icon { get; set; }
    }

    internal sealed class LibraryFile
    {
        [JsonProperty("version")] public int Version { get; set; }
        [JsonProperty("items")] public Dictionary<string, LocalMeta> Items { get; set; } = new Dictionary<string, LocalMeta>();
        [JsonProperty("collections")] public List<CollectionFile> Collections { get; set; } = new List<CollectionFile>();
        [JsonProperty("localFolders")] public List<LocalFolderFile> LocalFolders { get; set; } = new List<LocalFolderFile>();
        [JsonProperty("folderAssignments")] public Dictionary<string, string> FolderAssignments { get; set; } = new Dictionary<string, string>();
        [JsonProperty("pages")] public List<PageFile> Pages { get; set; } = new List<PageFile>();
    }

    internal sealed class LocalFolderFile
    {
        [JsonProperty("id")] public string Id { get; set; }
        [JsonProperty("name")] public string Name { get; set; }
        [JsonProperty("parentId")] public string ParentId { get; set; }
    }

    internal sealed class PageFile
    {
        [JsonProperty("id")] public string Id { get; set; }
        [JsonProperty("itemKeys")] public List<string> ItemKeys { get; set; } = new List<string>();
    }

    internal sealed class CollectionFile
    {
        [JsonProperty("id")] public string Id { get; set; }
        [JsonProperty("name")] public string Name { get; set; }
        [JsonProperty("itemKeys")] public List<string> ItemKeys { get; set; } = new List<string>();
    }

    internal sealed class LocalStoreFile
    {
        [JsonProperty("items")] public List<LocalBookmarkFile> Items { get; set; } = new List<LocalBookmarkFile>();
    }

    internal sealed class LocalBookmarkFile
    {
        [JsonProperty("id")] public string Id { get; set; }
        [JsonProperty("title")] public string Title { get; set; }
        [JsonProperty("url")] public string Url { get; set; }
        [JsonProperty("folderPath")] public List<string> FolderPath { get; set; } = new List<string>();
        [JsonProperty("createdAt")] public string CreatedAt { get; set; }
    }

    internal sealed class ImportedStoreFile
    {
        [JsonProperty("items")] public List<ImportedBookmarkFile> Items { get; set; } = new List<ImportedBookmarkFile>();
    }

    internal sealed class ImportedBookmarkFile
    {
        [JsonProperty("title")] public string Title { get; set; }
        [JsonProperty("url")] public string Url { get; set; }
        [JsonProperty("folderPath")] public List<string> FolderPath { get; set; } = new List<string>();
        [JsonProperty("addedAt")] public string AddedAt { get; set; }
    }

    internal sealed class WidgetIndex
    {
        [JsonProperty("schemaVersion")] public int SchemaVersion { get; set; }
        [JsonProperty("generatedAt")] public string GeneratedAt { get; set; }
        [JsonProperty("appVersion")] public string AppVersion { get; set; }
        [JsonProperty("items")] public List<WidgetIndexItem> Items { get; set; } = new List<WidgetIndexItem>();
        [JsonProperty("collections")] public List<WidgetCollection> Collections { get; set; } = new List<WidgetCollection>();
        [JsonProperty("folders")] public List<WidgetFolder> Folders { get; set; } = new List<WidgetFolder>();
        [JsonProperty("localFolders")] public List<WidgetLocalFolder> LocalFolders { get; set; } = new List<WidgetLocalFolder>();
        [JsonProperty("sources")] public List<WidgetSource> Sources { get; set; } = new List<WidgetSource>();
    }

    internal sealed class WidgetIndexItem
    {
        // Queue overlays edit only scalar fields. The shared index stays unchanged.
        public WidgetIndexItem CloneForDisplay() { return (WidgetIndexItem)MemberwiseClone(); }

        [JsonProperty("key")] public string Key { get; set; }
        [JsonProperty("title")] public string Title { get; set; }
        [JsonProperty("url")] public string Url { get; set; }
        [JsonProperty("domain")] public string Domain { get; set; }
        [JsonProperty("scheme")] public string Scheme { get; set; }
        [JsonProperty("sourceIds")] public List<string> SourceIds { get; set; } = new List<string>();
        [JsonProperty("sourceLabels")] public List<string> SourceLabels { get; set; } = new List<string>();
        [JsonProperty("folderPath")] public List<string> FolderPath { get; set; } = new List<string>();
        [JsonProperty("iconFile")] public string IconFile { get; set; }
        [JsonProperty("folderId")] public string FolderId { get; set; }
        [JsonProperty("pageIds")] public List<string> PageIds { get; set; } = new List<string>();
        [JsonProperty("tags")] public List<string> Tags { get; set; } = new List<string>();
        [JsonProperty("collectionIds")] public List<string> CollectionIds { get; set; } = new List<string>();
        [JsonProperty("pinned")] public bool Pinned { get; set; }
        [JsonProperty("hidden")] public bool Hidden { get; set; }
        [JsonProperty("openCount")] public int OpenCount { get; set; }
        [JsonProperty("lastOpenedAt")] public string LastOpenedAt { get; set; }
        [JsonProperty("addedAt")] public string AddedAt { get; set; }
        [JsonProperty("faviconKey")] public string FaviconKey { get; set; }
        [JsonProperty("searchText")] public string SearchText { get; set; }
    }

    internal sealed class WidgetCollection
    {
        [JsonProperty("id")] public string Id { get; set; }
        [JsonProperty("name")] public string Name { get; set; }
        [JsonProperty("itemKeys")] public List<string> ItemKeys { get; set; } = new List<string>();
    }

    internal sealed class WidgetFolder
    {
        [JsonProperty("key")] public string Key { get; set; }
        [JsonProperty("name")] public string Name { get; set; }
        [JsonProperty("path")] public List<string> Path { get; set; } = new List<string>();
        [JsonProperty("count")] public int Count { get; set; }
        [JsonProperty("sourceId")] public string SourceId { get; set; }
    }

    internal sealed class WidgetLocalFolder
    {
        [JsonProperty("id")] public string Id { get; set; }
        [JsonProperty("name")] public string Name { get; set; }
        [JsonProperty("parentId")] public string ParentId { get; set; }
        [JsonProperty("path")] public List<string> Path { get; set; } = new List<string>();
    }

    internal sealed class WidgetSource
    {
        [JsonProperty("id")] public string Id { get; set; }
        [JsonProperty("label")] public string Label { get; set; }
        [JsonProperty("browser")] public string Browser { get; set; }
        [JsonProperty("enabled")] public bool Enabled { get; set; }
        [JsonProperty("count")] public int Count { get; set; }
    }

    internal sealed class SourcesManifest
    {
        [JsonProperty("schemaVersion")] public int SchemaVersion { get; set; }
        [JsonProperty("generatedAt")] public string GeneratedAt { get; set; }
        [JsonProperty("sources")] public List<SourceManifestEntry> Sources { get; set; } = new List<SourceManifestEntry>();
    }

    internal sealed class SourceManifestEntry
    {
        [JsonProperty("id")] public string Id { get; set; }
        [JsonProperty("label")] public string Label { get; set; }
        [JsonProperty("browser")] public string Browser { get; set; }
        [JsonProperty("profile")] public string Profile { get; set; }
        [JsonProperty("filePath")] public string FilePath { get; set; }
        [JsonProperty("enabled")] public bool Enabled { get; set; } = true;
        [JsonProperty("kind")] public string Kind { get; set; }
        [JsonProperty("fromBackup")] public bool FromBackup { get; set; }
    }

    internal sealed class WidgetCommand
    {
        [JsonProperty("id")] public string Id { get; set; }
        [JsonProperty("type")] public string Type { get; set; }
        [JsonProperty("key")] public string Key { get; set; }
        [JsonProperty("url")] public string Url { get; set; }
        [JsonProperty("createdAt")] public string CreatedAt { get; set; }
    }

    internal sealed class CommandFile
    {
        [JsonProperty("version")] public int Version { get; set; } = 1;
        [JsonProperty("commands")] public List<WidgetCommand> Commands { get; set; } = new List<WidgetCommand>();
    }

    internal sealed class RectState
    {
        [JsonProperty("x")] public int X { get; set; }
        [JsonProperty("y")] public int Y { get; set; }
        [JsonProperty("width")] public int Width { get; set; }
        [JsonProperty("height")] public int Height { get; set; }

        public RectState Clone()
        {
            return new RectState { X = X, Y = Y, Width = Width, Height = Height };
        }
    }

    internal sealed class WidgetState
    {
        [JsonProperty("version")] public int Version { get; set; } = 1;
        [JsonProperty("display")] public string Display { get; set; } = "expanded";
        [JsonProperty("collapsedStyle")] public string CollapsedStyle { get; set; } = "capsule";
        [JsonProperty("expanded")] public RectState Expanded { get; set; }
        [JsonProperty("collapsed")] public RectState Collapsed { get; set; }
        [JsonProperty("monitor")] public string Monitor { get; set; }
        [JsonProperty("view")] public string View { get; set; }
        [JsonProperty("filterKind")] public string FilterKind { get; set; }
        [JsonProperty("filterId")] public string FilterId { get; set; }
        [JsonProperty("query")] public string Query { get; set; }
        [JsonProperty("page")] public int Page { get; set; }
    }
}
