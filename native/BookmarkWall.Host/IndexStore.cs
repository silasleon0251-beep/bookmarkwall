using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

namespace BookmarkWall.Host
{
    internal sealed class IndexStore
    {
        private readonly object _gate = new object();
        private readonly HostPaths _paths;
        private readonly HostSettings _settings;
        private readonly IndexBuilder _builder = new IndexBuilder();
        private WidgetIndex _index = new WidgetIndex();
        private string _stamp = "";

        public event Action Changed;

        public IndexStore(HostPaths paths, HostSettings settings)
        {
            _paths = paths;
            _settings = settings;
        }

        public HostPaths Paths
        {
            get { return _paths; }
        }

        public WidgetIndex Index
        {
            get
            {
                lock (_gate) return _index;
            }
        }

        public string LastError { get; private set; }

        public void Load()
        {
            WidgetIndex loaded = null;
            try
            {
                var electronFile = _paths.WidgetIndexFile;
                var hostFile = _paths.WidgetHostIndexFile;
                var electron = JsonFile.Read<WidgetIndex>(electronFile);
                var host = JsonFile.Read<WidgetIndex>(hostFile);
                var electronTime = File.Exists(electronFile) ? File.GetLastWriteTimeUtc(electronFile) : DateTime.MinValue;
                var hostTime = File.Exists(hostFile) ? File.GetLastWriteTimeUtc(hostFile) : DateTime.MinValue;
                loaded = electronTime >= hostTime ? electron : host;
            }
            catch (Exception ex)
            {
                LastError = ex.Message;
            }

            if (loaded == null || loaded.Items == null || loaded.Items.Count == 0)
            {
                try
                {
                    loaded = _builder.Build(_paths, _settings);
                    TryWriteHostIndex(loaded);
                }
                catch (Exception ex)
                {
                    LastError = ex.Message;
                    HostLog.Error("native index build failed", ex);
                }
            }

            lock (_gate)
            {
                _index = Normalize(loaded ?? new WidgetIndex());
            }
            _stamp = ComputeStamp();
            LastError = null;
            RaiseChanged();
        }

        public bool RefreshIfSourcesChanged()
        {
            try
            {
                var stamp = ComputeStamp();
                if (stamp == _stamp) return false;
                var built = _builder.Build(_paths, _settings);
                if (built.Items == null) return false;
                TryWriteHostIndex(built);
                lock (_gate) _index = Normalize(built);
                _stamp = stamp;
                LastError = null;
                RaiseChanged();
                return true;
            }
            catch (Exception ex)
            {
                LastError = ex.Message;
                HostLog.Warn("native index refresh failed: " + ex.Message);
                return false;
            }
        }

        public bool ReloadFromElectron()
        {
            try
            {
                var loaded = JsonFile.Read<WidgetIndex>(_paths.WidgetIndexFile);
                if (loaded == null || loaded.Items == null) return false;
                lock (_gate) _index = Normalize(loaded);
                _stamp = ComputeStamp();
                RaiseChanged();
                return true;
            }
            catch
            {
                return false;
            }
        }

        public List<WidgetIndexItem> Query(string view, string filterKind, string filterId, string query, bool includeHidden, CommandQueue pending = null)
        {
            WidgetIndex index;
            lock (_gate) index = _index;
            var items = index.Items ?? new List<WidgetIndexItem>();
            IEnumerable<WidgetIndexItem> source = pending == null ? items : pending.Preview(items);
            if (!includeHidden) source = source.Where(i => !i.Hidden);
            if (string.Equals(filterKind, "tag", StringComparison.OrdinalIgnoreCase) && !string.IsNullOrEmpty(filterId))
            {
                source = source.Where(i => i.Tags != null && i.Tags.Contains(filterId));
            }
            else if (string.Equals(filterKind, "folder", StringComparison.OrdinalIgnoreCase) && !string.IsNullOrEmpty(filterId))
            {
                source = source.Where(i => (i.FolderPath ?? new List<string>()).Count > 0 &&
                    (i.FolderPath[0] == filterId || string.Join(" / ", i.FolderPath) == filterId));
            }
            else if (string.Equals(filterKind, "collection", StringComparison.OrdinalIgnoreCase) && !string.IsNullOrEmpty(filterId))
            {
                source = source.Where(i => i.CollectionIds != null && i.CollectionIds.Contains(filterId));
            }
            else if (string.Equals(filterKind, "localfolder", StringComparison.OrdinalIgnoreCase) && !string.IsNullOrEmpty(filterId))
            {
                var allowed = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { filterId };
                var folders = index.LocalFolders ?? new List<WidgetLocalFolder>();
                var changed = true;
                while (changed)
                {
                    changed = false;
                    foreach (var folder in folders)
                    {
                        if (!string.IsNullOrEmpty(folder.ParentId) && allowed.Contains(folder.ParentId) && allowed.Add(folder.Id)) changed = true;
                    }
                }
                source = source.Where(i => !string.IsNullOrEmpty(i.FolderId) && allowed.Contains(i.FolderId));
            }

            if (!string.IsNullOrWhiteSpace(query))
            {
                var tokens = query.ToLowerInvariant().Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries);
                var scored = new List<Tuple<WidgetIndexItem, int>>();
                foreach (var item in source)
                {
                    var text = (item.SearchText ?? "").ToLowerInvariant();
                    var score = 0;
                    var match = true;
                    foreach (var token in tokens)
                    {
                        if (!text.Contains(token))
                        {
                            match = false;
                            break;
                        }
                        if ((item.Title ?? "").ToLowerInvariant().Contains(token)) score += 20;
                        if ((item.Domain ?? "").ToLowerInvariant().Contains(token)) score += 10;
                    }
                    if (match) scored.Add(Tuple.Create(item, score + (item.Pinned ? 5 : 0) + Math.Min(10, item.OpenCount)));
                }
                return scored.OrderByDescending(x => x.Item2).ThenBy(x => x.Item1.Title, StringComparer.CurrentCultureIgnoreCase)
                    .Select(x => x.Item1).Take(300).ToList();
            }

            if (view == "recent")
            {
                source = source.OrderByDescending(i => Time(i.LastOpenedAt)).ThenByDescending(i => Time(i.AddedAt));
            }
            else if (view == "frequent")
            {
                source = source.OrderByDescending(i => i.OpenCount).ThenByDescending(i => Time(i.LastOpenedAt));
            }
            else if (view == "pinned")
            {
                source = source.OrderByDescending(i => i.Pinned).ThenByDescending(i => Time(i.LastOpenedAt)).ThenByDescending(i => Time(i.AddedAt));
            }
            else
            {
                source = source.OrderByDescending(i => i.Pinned).ThenByDescending(i => Time(i.LastOpenedAt))
                    .ThenByDescending(i => i.OpenCount).ThenByDescending(i => Time(i.AddedAt));
            }
            return source.ToList();
        }

        private static long Time(string value)
        {
            DateTimeOffset date;
            return DateTimeOffset.TryParse(value, out date) ? date.ToUnixTimeMilliseconds() : 0;
        }

        private WidgetIndex Normalize(WidgetIndex index)
        {
            index.Items = index.Items ?? new List<WidgetIndexItem>();
            index.Collections = index.Collections ?? new List<WidgetCollection>();
            index.Folders = index.Folders ?? new List<WidgetFolder>();
            index.Sources = index.Sources ?? new List<WidgetSource>();
            foreach (var item in index.Items)
            {
                item.Tags = item.Tags ?? new List<string>();
                item.FolderPath = item.FolderPath ?? new List<string>();
                item.CollectionIds = item.CollectionIds ?? new List<string>();
                item.SourceIds = item.SourceIds ?? new List<string>();
                item.SourceLabels = item.SourceLabels ?? new List<string>();
            }
            return index;
        }

        private void TryWriteHostIndex(WidgetIndex index)
        {
            try
            {
                JsonFile.Write(_paths.WidgetHostIndexFile, index);
            }
            catch (Exception ex)
            {
                HostLog.Warn("host index write failed: " + ex.Message);
            }
        }

        private string ComputeStamp()
        {
            var files = new List<string>
            {
                _paths.SettingsFile, _paths.LibraryFile, _paths.LocalFile, _paths.ImportedFile,
                _paths.WidgetSourcesFile, _paths.WidgetIndexFile
            };
            var builder = new System.Text.StringBuilder();
            var manifest = JsonFile.Read<SourcesManifest>(_paths.WidgetSourcesFile);
            if (manifest != null && manifest.Sources != null)
            {
                foreach (var source in manifest.Sources)
                {
                    if (source != null && !string.IsNullOrWhiteSpace(source.FilePath)) files.Add(source.FilePath);
                }
            }
            foreach (var file in files)
            {
                try
                {
                    if (File.Exists(file))
                    {
                        var info = new FileInfo(file);
                        builder.Append(file).Append('|').Append(info.Length).Append('|').Append(info.LastWriteTimeUtc.Ticks).Append(';');
                    }
                }
                catch
                {
                    /* ignore */
                }
            }
            return builder.ToString();
        }

        private void RaiseChanged()
        {
            var handler = Changed;
            if (handler != null) handler();
        }
    }
}
