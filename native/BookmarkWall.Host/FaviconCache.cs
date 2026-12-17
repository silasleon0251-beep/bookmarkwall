using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Linq;

namespace BookmarkWall.Host
{
    internal sealed class FaviconCache : IDisposable
    {
        private readonly string _directory;
        private readonly Dictionary<string, Image> _cache = new Dictionary<string, Image>(StringComparer.OrdinalIgnoreCase);
        private readonly Queue<string> _order = new Queue<string>();
        private readonly Dictionary<string, DateTime> _missing = new Dictionary<string, DateTime>(StringComparer.OrdinalIgnoreCase);
        private const int MaxItems = 160;

        public FaviconCache(string directory)
        {
            _directory = directory;
        }

        public Image Get(string faviconKey)
        {
            if (string.IsNullOrWhiteSpace(faviconKey) || Path.GetFileName(faviconKey) != faviconKey) return null;
            Image cached;
            if (_cache.TryGetValue(faviconKey, out cached)) return cached;
            if (_missing.TryGetValue(faviconKey, out var retryAt) && DateTime.UtcNow < retryAt) return null;
            try
            {
                var candidates = new[] { ".png", ".ico", ".gif", ".jpg", ".jpeg" };
                foreach (var extension in candidates)
                {
                    var file = Path.Combine(_directory, faviconKey + extension);
                    if (!File.Exists(file)) continue;
                    using (var stream = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                    using (var image = Image.FromStream(stream))
                    {
                        var copy = new Bitmap(image);
                        _cache[faviconKey] = copy;
                        _missing.Remove(faviconKey);
                        _order.Enqueue(faviconKey);
                        Trim();
                        return copy;
                    }
                }
            }
            catch
            {
                /* corrupt icon */
            }
            if (_missing.Count >= 512) _missing.Clear();
            _missing[faviconKey] = DateTime.UtcNow.AddSeconds(15);
            return null;
        }

        private void Trim()
        {
            while (_order.Count > MaxItems)
            {
                var key = _order.Dequeue();
                Image image;
                if (_cache.TryGetValue(key, out image))
                {
                    image.Dispose();
                    _cache.Remove(key);
                }
            }
        }

        public void Dispose()
        {
            foreach (var image in _cache.Values) image.Dispose();
            _cache.Clear();
            _missing.Clear();
        }
    }
}
