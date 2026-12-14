using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using Newtonsoft.Json.Linq;
using TinyPinyin;

namespace BookmarkWall.Host
{
    internal sealed class RawEntry
    {
        public string SourceId { get; set; }
        public string SourceLabel { get; set; }
        public string Browser { get; set; }
        public string Profile { get; set; }
        public string Id { get; set; }
        public string Title { get; set; }
        public string Url { get; set; }
        public List<string> FolderPath { get; set; } = new List<string>();
        public string DateAdded { get; set; }
        public string DateLastUsed { get; set; }
    }

    internal static class CanonicalUrl
    {
        public static string Normalize(string raw, out string canonical, out string domain, out string scheme)
        {
            canonical = "";
            domain = "";
            scheme = "other";
            var trimmed = (raw ?? "").Trim();
            if (trimmed.Length == 0) return "";
            var lower = trimmed.ToLowerInvariant();
            if (lower.StartsWith("javascript:"))
            {
                canonical = "javascript:" + trimmed.Substring(11);
                domain = "书签小工具";
                return trimmed;
            }
            if (lower.StartsWith("mailto:"))
            {
                var address = trimmed.Substring(7).Split('?')[0];
                canonical = "mailto:" + address.ToLowerInvariant();
                var at = address.LastIndexOf('@');
                domain = at >= 0 ? address.Substring(at + 1).ToLowerInvariant() : "邮件";
                scheme = "mailto";
                return trimmed;
            }

            var candidate = trimmed;
            if (!System.Text.RegularExpressions.Regex.IsMatch(candidate, "^[a-z][a-z0-9+.-]*:", System.Text.RegularExpressions.RegexOptions.IgnoreCase)
                && System.Text.RegularExpressions.Regex.IsMatch(candidate, @"^[\w.-]+\.[a-z]{2,}", System.Text.RegularExpressions.RegexOptions.IgnoreCase))
            {
                candidate = "https://" + candidate;
            }

            Uri uri;
            if (!Uri.TryCreate(candidate, UriKind.Absolute, out uri))
            {
                canonical = trimmed;
                domain = GuessDomain(trimmed);
                return trimmed;
            }

            if (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps)
            {
                var host = uri.Host.ToLowerInvariant();
                var path = uri.AbsolutePath.Length == 0 ? "/" : uri.AbsolutePath;
                if (path.Length > 1 && path.EndsWith("/")) path = path.TrimEnd('/');
                canonical = uri.Scheme + "://" + host + path + uri.Query + uri.Fragment;
                domain = uri.Host;
                scheme = uri.Scheme;
                return trimmed;
            }

            if (uri.Scheme == Uri.UriSchemeFile)
            {
                var path = Uri.UnescapeDataString(uri.AbsolutePath).Replace('/', '\\').TrimStart('\\');
                try
                {
                    path = Path.GetFullPath(path);
                }
                catch
                {
                    /* keep */
                }
                if (path.Length >= 2 && char.IsLetter(path[0]) && path[1] == ':') path = char.ToLowerInvariant(path[0]) + path.Substring(1);
                canonical = "file:///" + path.ToLowerInvariant();
                domain = "本地文件";
                scheme = "file";
                return trimmed;
            }

            canonical = uri.Scheme + "://" + uri.Host + uri.AbsolutePath + uri.Query + uri.Fragment;
            domain = uri.Host;
            scheme = "other";
            return trimmed;
        }

        public static string Key(string canonical)
        {
            using (var sha = SHA1.Create())
            {
                var bytes = sha.ComputeHash(Encoding.UTF8.GetBytes(canonical ?? ""));
                var builder = new StringBuilder(bytes.Length * 2);
                foreach (var b in bytes) builder.Append(b.ToString("x2"));
                return builder.ToString();
            }
        }

        private static string GuessDomain(string value)
        {
            try
            {
                var match = System.Text.RegularExpressions.Regex.Match(value, @"^[a-z][a-z0-9+.-]*://([^/]+)", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
                if (match.Success) return match.Groups[1].Value.ToLowerInvariant();
            }
            catch
            {
                /* ignore */
            }
            return "";
        }
    }

    internal sealed class IndexBuilder
    {
        private static readonly Dictionary<string, string[]> BrowserDirs = new Dictionary<string, string[]>
        {
            { "edge", new[] { "Microsoft", "Edge", "User Data" } },
            { "chrome", new[] { "Google", "Chrome", "User Data" } },
            { "quark", new[] { "Quark", "User Data" } },
            { "doubao", new[] { "Doubao", "User Data" } },
            { "qianwen", new[] { "Qianwen", "User Data" } }
        };

        private static readonly Dictionary<string, string> BrowserLabels = new Dictionary<string, string>
        {
            { "edge", "Edge" }, { "chrome", "Chrome" }, { "chrome-backup", "Chrome 备份" },
            { "quark", "夸克" }, { "doubao", "豆包" }, { "qianwen", "千问" },
            { "local", "本地书签" }, { "imported", "本地导入" }, { "custom", "自定义" }
        };

        private static readonly string[] ProfileSkip =
        {
            "Guest Profile", "System Profile", "Crashpad", "ShaderCache", "GrShaderCache",
            "GraphiteDawnCache", "GPUPersistentCache", "component_crx_cache", "extensions_crx_cache",
            "BrowserMetrics", "Snapshots", "Safe Browsing", "CertificateRevocation"
        };

        public WidgetIndex Build(HostPaths paths, HostSettings settings)
        {
            var manifest = JsonFile.Read<SourcesManifest>(paths.WidgetSourcesFile) ?? BuildManifestFromDisk(paths, settings);
            var library = JsonFile.Read<LibraryFile>(paths.LibraryFile) ?? new LibraryFile();
            var entries = new List<RawEntry>();
            var sources = new List<WidgetSource>();

            foreach (var source in manifest.Sources ?? new List<SourceManifestEntry>())
            {
                if (source == null || string.IsNullOrWhiteSpace(source.Id)) continue;
                var enabled = source.Enabled;
                if (settings.Sources.Overrides != null && settings.Sources.Overrides.ContainsKey(source.Id))
                {
                    enabled = settings.Sources.Overrides[source.Id];
                }
                var sourceEntries = ReadSource(paths, source);
                sources.Add(new WidgetSource
                {
                    Id = source.Id,
                    Label = string.IsNullOrWhiteSpace(source.Label) ? SourceLabel(source.Browser) : source.Label,
                    Browser = source.Browser ?? "custom",
                    Enabled = enabled,
                    Count = sourceEntries.Count
                });
                if (enabled) entries.AddRange(sourceEntries);
            }

            var merged = Merge(entries, library, sources);
            return new WidgetIndex
            {
                SchemaVersion = 2,
                GeneratedAt = DateTime.UtcNow.ToString("o"),
                AppVersion = "0.4.0-host",
                Items = merged,
                LocalFolders = BuildLocalFolders(library),
                Collections = (library.Collections ?? new List<CollectionFile>())
                    .Where(c => c != null && !string.IsNullOrWhiteSpace(c.Id))
                    .Select(c => new WidgetCollection
                    {
                        Id = c.Id,
                        Name = c.Name ?? "",
                        ItemKeys = c.ItemKeys ?? new List<string>()
                    }).ToList(),
                Folders = BuildFolders(entries, sources),
                Sources = sources
            };
        }

        private SourcesManifest BuildManifestFromDisk(HostPaths paths, HostSettings settings)
        {
            var manifest = new SourcesManifest { SchemaVersion = 1, GeneratedAt = DateTime.UtcNow.ToString("o") };
            var localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            foreach (var pair in BrowserDirs)
            {
                var userData = Path.Combine(localAppData, Path.Combine(pair.Value));
                if (!Directory.Exists(userData)) continue;
                foreach (var profile in SafeDirs(userData))
                {
                    if (ProfileSkip.Contains(profile.Name, StringComparer.OrdinalIgnoreCase)) continue;
                    var bookmarks = Path.Combine(profile.FullName, "Bookmarks");
                    if (File.Exists(bookmarks))
                    {
                        manifest.Sources.Add(new SourceManifestEntry
                        {
                            Id = pair.Key + ":" + profile.Name,
                            Label = BrowserLabels[pair.Key] + " · " + ProfileLabel(profile.Name),
                            Browser = pair.Key,
                            Profile = profile.Name,
                            FilePath = bookmarks,
                            Enabled = true,
                            Kind = "chromium"
                        });
                    }
                    if (pair.Key == "chrome")
                    {
                        var backup = Path.Combine(profile.FullName, "Bookmarks.bak");
                        if (File.Exists(backup))
                        {
                            manifest.Sources.Add(new SourceManifestEntry
                            {
                                Id = "chrome:" + profile.Name + ":backup",
                                Label = "Chrome 备份 · " + ProfileLabel(profile.Name),
                                Browser = "chrome-backup",
                                Profile = profile.Name,
                                FilePath = backup,
                                Enabled = true,
                                Kind = "chromium",
                                FromBackup = true
                            });
                        }
                    }
                }
            }

            manifest.Sources.Add(new SourceManifestEntry
            {
                Id = "local", Label = "本地书签", Browser = "local",
                FilePath = paths.LocalFile,
                Enabled = true, Kind = "local"
            });
            manifest.Sources.Add(new SourceManifestEntry
            {
                Id = "imported", Label = "本地导入", Browser = "imported",
                FilePath = paths.ImportedFile,
                Enabled = true, Kind = "imported"
            });
            foreach (var custom in settings.Sources.Custom ?? new List<CustomSource>())
            {
                if (custom == null || string.IsNullOrWhiteSpace(custom.Path)) continue;
                manifest.Sources.Add(new SourceManifestEntry
                {
                    Id = "custom:" + custom.Id,
                    Label = string.IsNullOrWhiteSpace(custom.Label) ? "自定义书签" : custom.Label,
                    Browser = "custom",
                    FilePath = custom.Path,
                    Enabled = custom.Enabled,
                    Kind = "custom"
                });
            }
            return manifest;
        }

        private static IEnumerable<DirectoryInfo> SafeDirs(string path)
        {
            try
            {
                return new DirectoryInfo(path).GetDirectories()
                    .Where(d => !d.Name.StartsWith("."))
                    .OrderByDescending(d => d.Name == "Default")
                    .ThenBy(d => d.Name)
                    .ToList();
            }
            catch
            {
                return Enumerable.Empty<DirectoryInfo>();
            }
        }

        private static string ProfileLabel(string name)
        {
            if (name == "Default") return "默认";
            if (name.StartsWith("Profile ")) return "配置 " + name.Substring(8);
            return name;
        }

        private List<RawEntry> ReadSource(HostPaths paths, SourceManifestEntry source)
        {
            try
            {
                if (source.Kind == "local") return ReadLocal(paths.LocalFile);
                if (source.Kind == "imported") return ReadImported(paths.ImportedFile);
                if (string.IsNullOrWhiteSpace(source.FilePath) || !File.Exists(source.FilePath)) return new List<RawEntry>();
                return ReadChromium(source);
            }
            catch (Exception ex)
            {
                HostLog.Warn("index source failed " + source.Id + ": " + ex.Message);
                return new List<RawEntry>();
            }
        }

        private List<RawEntry> ReadLocal(string file)
        {
            var list = new List<RawEntry>();
            var data = JsonFile.Read<LocalStoreFile>(file);
            if (data == null) return list;
            foreach (var item in data.Items ?? new List<LocalBookmarkFile>())
            {
                if (item == null || string.IsNullOrWhiteSpace(item.Url)) continue;
                list.Add(new RawEntry
                {
                    SourceId = "local",
                    SourceLabel = "本地书签",
                    Browser = "local",
                    Profile = "",
                    Id = "local-" + (item.Id ?? ""),
                    Title = item.Title ?? "",
                    Url = item.Url,
                    FolderPath = item.FolderPath != null && item.FolderPath.Count > 0 ? item.FolderPath : new List<string> { "本地书签" },
                    DateAdded = item.CreatedAt
                });
            }
            return list;
        }

        private List<RawEntry> ReadImported(string file)
        {
            var list = new List<RawEntry>();
            var data = JsonFile.Read<ImportedStoreFile>(file);
            if (data == null) return list;
            var index = 0;
            foreach (var item in data.Items ?? new List<ImportedBookmarkFile>())
            {
                index++;
                if (item == null || string.IsNullOrWhiteSpace(item.Url)) continue;
                list.Add(new RawEntry
                {
                    SourceId = "imported",
                    SourceLabel = "本地导入",
                    Browser = "imported",
                    Profile = "",
                    Id = "imported-" + index,
                    Title = item.Title ?? "",
                    Url = item.Url,
                    FolderPath = item.FolderPath != null && item.FolderPath.Count > 0 ? item.FolderPath : new List<string> { "本地导入" },
                    DateAdded = item.AddedAt
                });
            }
            return list;
        }

        private List<RawEntry> ReadChromium(SourceManifestEntry source)
        {
            var result = new List<RawEntry>();
            var text = File.ReadAllText(source.FilePath, Encoding.UTF8);
            var root = JObject.Parse(text);
            var roots = root["roots"] as JObject;
            if (roots == null) return result;
            var fallback = new Dictionary<string, string>
            {
                { "bookmark_bar", "书签栏" }, { "other", "其他书签" },
                { "synced", "移动设备书签" }, { "workspaces_v2", "工作区" }
            };
            foreach (var property in roots.Properties())
            {
                var node = property.Value as JObject;
                if (node == null) continue;
                var rootName = (string)node["name"];
                if (string.IsNullOrWhiteSpace(rootName))
                {
                    rootName = fallback.ContainsKey(property.Name) ? fallback[property.Name] : property.Name;
                }
                var type = (string)node["type"];
                if (type == "url") Walk(node, new List<string> { rootName }, source, result);
                else if (node["children"] is JArray children)
                {
                    foreach (var child in children.OfType<JObject>()) Walk(child, new List<string> { rootName }, source, result);
                }
            }
            return result;
        }

        private void Walk(JObject node, List<string> folder, SourceManifestEntry source, List<RawEntry> output)
        {
            if (node == null || output.Count > 100000) return;
            var type = (string)node["type"];
            if (type == "folder")
            {
                var name = ((string)node["name"] ?? "未命名文件夹").Trim();
                var next = new List<string>(folder) { name };
                var children = node["children"] as JArray;
                if (children != null)
                {
                    foreach (var child in children.OfType<JObject>()) Walk(child, next, source, output);
                }
                return;
            }
            if (type != "url") return;
            var url = ((string)node["url"] ?? "").Trim();
            if (url.Length == 0) return;
            output.Add(new RawEntry
            {
                SourceId = source.Id,
                SourceLabel = string.IsNullOrWhiteSpace(source.Label) ? SourceLabel(source.Browser) : source.Label,
                Browser = source.Browser ?? "custom",
                Profile = source.Profile ?? "",
                Id = (string)node["id"] ?? (string)node["guid"] ?? ("node-" + output.Count),
                Title = (string)node["name"] ?? "",
                Url = url,
                FolderPath = folder.Count > 0 ? folder : new List<string> { "未分类" },
                DateAdded = ChromeTime(node["date_added"] == null ? null : node["date_added"].ToString()),
                DateLastUsed = ChromeTime(node["date_last_used"] == null ? null : node["date_last_used"].ToString())
            });
        }

        private static string ChromeTime(string raw)
        {
            if (string.IsNullOrWhiteSpace(raw)) return null;
            long value;
            if (!long.TryParse(raw, NumberStyles.Integer, CultureInfo.InvariantCulture, out value)) return null;
            if (value <= 11644473600000000L) return null;
            var ms = value / 1000L + 11644473600000L;
            try
            {
                var date = DateTimeOffset.FromUnixTimeMilliseconds(ms);
                return date.Year >= 1970 ? date.UtcDateTime.ToString("o") : null;
            }
            catch
            {
                return null;
            }
        }

        private List<WidgetIndexItem> Merge(List<RawEntry> entries, LibraryFile library, List<WidgetSource> sources)
        {
            var groups = new Dictionary<string, WidgetIndexItem>();
            var sourceById = sources.ToDictionary(s => s.Id, s => s, StringComparer.OrdinalIgnoreCase);
            foreach (var entry in entries)
            {
                string canonical, domain, scheme;
                CanonicalUrl.Normalize(entry.Url, out canonical, out domain, out scheme);
                if (string.IsNullOrWhiteSpace(canonical)) continue;
                var key = CanonicalUrl.Key(canonical);
                WidgetIndexItem item;
                if (!groups.TryGetValue(key, out item))
                {
                    item = new WidgetIndexItem
                    {
                        Key = key,
                        Url = entry.Url,
                        Domain = domain,
                        Scheme = scheme,
                        AddedAt = entry.DateAdded,
                        LastOpenedAt = null,
                        SearchText = ""
                    };
                    groups[key] = item;
                }
                if (string.IsNullOrWhiteSpace(item.Title) || entry.Browser == "local" ||
                    (CompareTime(entry.DateAdded, item.AddedAt) >= 0 && !IsLocalTitle(item)))
                {
                    item.Title = (entry.Title ?? "").Trim();
                }
                if (CompareTime(entry.DateAdded, item.AddedAt) > 0) item.AddedAt = entry.DateAdded;
                if (!item.SourceIds.Contains(entry.SourceId)) item.SourceIds.Add(entry.SourceId);
                var label = string.IsNullOrWhiteSpace(entry.SourceLabel) ? SourceLabel(entry.Browser) : entry.SourceLabel;
                if (!item.SourceLabels.Contains(label)) item.SourceLabels.Add(label);
                if (item.FolderPath == null || item.FolderPath.Count == 0) item.FolderPath = entry.FolderPath ?? new List<string>();
            }

            foreach (var pair in groups)
            {
                var item = pair.Value;
                LocalMeta meta;
                if (library.Items != null && library.Items.TryGetValue(pair.Key, out meta) && meta != null)
                {
                    item.Tags = meta.Tags ?? new List<string>();
                    item.Pinned = meta.Pinned;
                    item.Hidden = meta.Hidden;
                    item.OpenCount = meta.OpenCount;
                    item.LastOpenedAt = meta.LastOpenedAt;
                    item.IconFile = meta.Icon;
                }
                if (library.FolderAssignments != null && library.FolderAssignments.ContainsKey(pair.Key))
                {
                    item.FolderId = library.FolderAssignments[pair.Key];
                }
                item.PageIds = (library.Pages ?? new List<PageFile>())
                    .Where(p => p != null && p.ItemKeys != null && p.ItemKeys.Contains(pair.Key))
                    .Select(p => p.Id).ToList();
                if (string.IsNullOrWhiteSpace(item.Title)) item.Title = string.IsNullOrWhiteSpace(item.Domain) ? item.Url : item.Domain;
                item.CollectionIds = (library.Collections ?? new List<CollectionFile>())
                    .Where(c => c != null && c.ItemKeys != null && c.ItemKeys.Contains(pair.Key))
                    .Select(c => c.Id).ToList();
                item.FaviconKey = CanonicalUrl.Key(item.Domain ?? "");
                item.SearchText = BuildSearchText(item);
            }

            return groups.Values
                .OrderByDescending(i => i.Pinned)
                .ThenByDescending(i => ParseTime(i.LastOpenedAt))
                .ThenByDescending(i => i.OpenCount)
                .ThenByDescending(i => ParseTime(i.AddedAt))
                .ThenBy(i => i.Title, StringComparer.CurrentCultureIgnoreCase)
                .ToList();
        }

        private static bool IsLocalTitle(WidgetIndexItem item)
        {
            return item.SourceIds != null && item.SourceIds.Contains("local");
        }

        private static long ParseTime(string value)
        {
            DateTimeOffset date;
            return DateTimeOffset.TryParse(value, out date) ? date.ToUnixTimeMilliseconds() : 0;
        }

        private static int CompareTime(string left, string right)
        {
            return ParseTime(left).CompareTo(ParseTime(right));
        }

        private static List<WidgetLocalFolder> BuildLocalFolders(LibraryFile library)
        {
            var result = new List<WidgetLocalFolder>();
            var folders = library.LocalFolders ?? new List<LocalFolderFile>();
            foreach (var folder in folders)
            {
                if (folder == null || string.IsNullOrWhiteSpace(folder.Id)) continue;
                var path = new List<string>();
                var cursor = folder;
                var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                while (cursor != null && !string.IsNullOrWhiteSpace(cursor.Id) && seen.Add(cursor.Id))
                {
                    path.Insert(0, cursor.Name ?? "");
                    cursor = string.IsNullOrWhiteSpace(cursor.ParentId)
                        ? null
                        : folders.FirstOrDefault(f => f != null && f.Id == cursor.ParentId);
                }
                result.Add(new WidgetLocalFolder { Id = folder.Id, Name = folder.Name ?? "", ParentId = folder.ParentId, Path = path });
            }
            return result;
        }

        private static string BuildSearchText(WidgetIndexItem item)
        {
            var builder = new StringBuilder();
            builder.Append(item.Title).Append(' ');
            builder.Append(item.Domain).Append(' ');
            builder.Append(item.Url).Append(' ');
            foreach (var tag in item.Tags ?? new List<string>()) builder.Append(tag).Append(' ');
            foreach (var folder in item.FolderPath ?? new List<string>()) builder.Append(folder).Append(' ');
            foreach (var label in item.SourceLabels ?? new List<string>()) builder.Append(label).Append(' ');
            try
            {
                var full = PinyinHelper.GetPinyin(item.Title ?? "", "");
                var initials = PinyinHelper.GetPinyinInitials(item.Title ?? "");
                builder.Append(full).Append(' ');
                builder.Append(initials).Append(' ');
                builder.Append((full ?? "").Replace(" ", ""));
            }
            catch
            {
                /* pinyin is optional */
            }
            var text = builder.ToString().ToLowerInvariant();
            return text.Length > 4000 ? text.Substring(0, 4000) : text;
        }

        private List<WidgetFolder> BuildFolders(List<RawEntry> entries, List<WidgetSource> sources)
        {
            var sourceOrder = sources.Select((s, i) => new { s.Id, Index = i })
                .ToDictionary(x => x.Id, x => x.Index, StringComparer.OrdinalIgnoreCase);
            var nodes = new Dictionary<string, MutableFolder>(StringComparer.Ordinal);
            foreach (var entry in entries)
            {
                MutableFolder root;
                if (!nodes.TryGetValue(entry.SourceId, out root))
                {
                    root = new MutableFolder();
                    nodes[entry.SourceId] = root;
                }
                var current = root;
                foreach (var part in entry.FolderPath ?? new List<string>())
                {
                    MutableFolder child;
                    if (!current.Children.TryGetValue(part, out child))
                    {
                        child = new MutableFolder();
                        current.Children[part] = child;
                    }
                    child.Count++;
                    current = child;
                }
            }
            var result = new List<WidgetFolder>();
            foreach (var pair in nodes)
            {
                var source = sources.FirstOrDefault(s => s.Id == pair.Key);
                AddFolderNodes(result, pair.Value, new List<string>(), pair.Key, source == null ? pair.Key : source.Label, sourceOrder);
            }
            return result;
        }

        private static void AddFolderNodes(List<WidgetFolder> output, MutableFolder node, List<string> parent, string sourceId, string sourceLabel, Dictionary<string, int> order)
        {
            foreach (var pair in node.Children)
            {
                var path = new List<string>(parent) { pair.Key };
                output.Add(new WidgetFolder
                {
                    Key = sourceId + "|" + string.Join("\u0001", path),
                    Name = pair.Key,
                    Path = path,
                    Count = pair.Value.Count,
                    SourceId = sourceId
                });
                AddFolderNodes(output, pair.Value, path, sourceId, sourceLabel, order);
            }
        }

        private static string SourceLabel(string browser)
        {
            if (string.IsNullOrWhiteSpace(browser)) return "自定义";
            string label;
            return BrowserLabels.TryGetValue(browser, out label) ? label : browser;
        }

        private sealed class MutableFolder
        {
            public int Count;
            public readonly Dictionary<string, MutableFolder> Children = new Dictionary<string, MutableFolder>(StringComparer.Ordinal);
        }
    }
}
