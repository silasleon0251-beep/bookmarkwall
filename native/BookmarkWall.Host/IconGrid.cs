using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.IO;
using System.Linq;
using System.Windows.Forms;

namespace BookmarkWall.Host
{
    internal sealed class IconGrid : Control
    {
        private readonly FaviconCache _favicons;
        private readonly HostPaths _paths;
        private readonly WidgetSettings _settings;
        private readonly Font _labelFont = new Font("Segoe UI", 9f);
        private readonly Font _smallFont = new Font("Segoe UI", 8f);
        private readonly Font _fallbackFont = new Font("Segoe UI", 16f, FontStyle.Bold);
        private readonly StringFormat _center = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center, Trimming = StringTrimming.EllipsisCharacter, FormatFlags = StringFormatFlags.NoWrap };
        private readonly StringFormat _wrap = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Near, Trimming = StringTrimming.EllipsisCharacter };
        private List<WidgetIndexItem> _items = new List<WidgetIndexItem>();
        private readonly Dictionary<string, Image> _customIcons = new Dictionary<string, Image>(StringComparer.OrdinalIgnoreCase);
        private int _page;
        private int _hover = -1;
        private const int Columns = 4;
        private const int Rows = 2;
        private const int PageSize = Columns * Rows;

        public event Action<WidgetIndexItem> OpenRequested;
        public event Action<int> PageChanged;
        public event Action<WidgetIndexItem, Point> ContextRequested;

        public IconGrid(FaviconCache favicons, HostPaths paths, WidgetSettings settings)
        {
            _favicons = favicons;
            _paths = paths;
            _settings = settings;
            DoubleBuffered = true;
            TabStop = true;
            BackColor = Color.FromArgb(16, 23, 36);
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.ResizeRedraw, true);
        }

        public int PageCount
        {
            get { return Math.Max(1, (_items.Count + PageSize - 1) / PageSize); }
        }

        public int PageIndex
        {
            get { return _page; }
        }

        public void SetItems(List<WidgetIndexItem> items, int page = 0)
        {
            _items = items ?? new List<WidgetIndexItem>();
            _page = Math.Max(0, Math.Min(PageCount - 1, page));
            _hover = -1;
            Invalidate();
        }

        private void ChangePage(int page)
        {
            var next = Math.Max(0, Math.Min(PageCount - 1, page));
            if (next == _page) return;
            _page = next;
            _hover = -1;
            PageChanged?.Invoke(_page);
            Invalidate();
        }

        public void ApplySettings()
        {
            Invalidate();
        }

        private WidgetPalette Palette
        {
            get { return WidgetPalette.Resolve(_settings == null ? "system" : _settings.Theme); }
        }

        private int TileSize
        {
            get
            {
                if (_settings != null && _settings.IconSize == "small") return 44;
                if (_settings != null && _settings.IconSize == "large") return 76;
                return 60;
            }
        }

        private int PageBarHeight { get { return _items.Count > PageSize ? 26 : 8; } }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            var palette = Palette;
            g.Clear(palette.Background);
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            if (_items.Count == 0)
            {
                using (var brush = new SolidBrush(palette.Muted))
                    g.DrawString("没有匹配的书签", _labelFont, brush, new RectangleF(0, 24, Width, 40), _center);
                return;
            }

            var top = 8;
            var bottom = Height - PageBarHeight - 4;
            var cellWidth = Math.Max(40, (Width - 16) / Columns);
            var cellHeight = Math.Max(50, (bottom - top) / Rows);
            var tile = TileSize;
            var first = _page * PageSize;
            for (var i = 0; i < PageSize && first + i < _items.Count; i++)
            {
                var index = first + i;
                var col = i % Columns;
                var row = i / Columns;
                var cell = new Rectangle(8 + col * cellWidth, top + row * cellHeight, cellWidth, cellHeight);
                DrawItem(g, palette, _items[index], index, cell, tile, index == _hover);
            }
            DrawPageBar(g, palette);
        }

        private void DrawItem(Graphics g, WidgetPalette palette, WidgetIndexItem item, int index, Rectangle cell, int tile, bool hover)
        {
            if (hover)
            {
                using (var path = BookmarkList.RoundRect(new Rectangle(cell.X + 4, cell.Y + 2, cell.Width - 8, cell.Height - 4), 12))
                using (var brush = new SolidBrush(palette.Hover)) g.FillPath(brush, path);
            }
            var contentHeight = tile + 48;
            var tileTop = cell.Y + Math.Max(4, (cell.Height - contentHeight) / 2);
            var tileRect = new Rectangle(cell.X + (cell.Width - tile) / 2, tileTop, tile, tile);
            using (var path = BookmarkList.RoundRect(tileRect, Math.Max(9, tile / 5)))
            using (var brush = new SolidBrush(palette.Tile))
            {
                g.FillPath(brush, path);
                using (var pen = new Pen(palette.Border, 1)) g.DrawPath(pen, path);
            }
            var icon = LoadIcon(item);
            if (icon != null)
            {
                var size = tile - 18;
                g.DrawImage(icon, new Rectangle(tileRect.X + 9, tileRect.Y + 9, size, size));
            }
            else
            {
                using (var brush = new SolidBrush(WidgetPalette.HueColor(item.Domain ?? item.Key)))
                using (var path = BookmarkList.RoundRect(new Rectangle(tileRect.X + 4, tileRect.Y + 4, tile - 8, tile - 8), Math.Max(7, tile / 5)))
                    g.FillPath(brush, path);
                var letter = string.IsNullOrWhiteSpace(item.Domain) ? "书" : item.Domain.Trim()[0].ToString().ToUpperInvariant();
                using (var brush = new SolidBrush(Color.White))
                    g.DrawString(letter, _fallbackFont, brush, new RectangleF(tileRect.X, tileRect.Y, tileRect.Width, tileRect.Height), _center);
            }
            if (item.Pinned)
            {
                using (var brush = new SolidBrush(palette.Accent))
                    g.FillEllipse(brush, new Rectangle(tileRect.Right - 14, tileRect.Y + 3, 11, 11));
            }
            var labelRect = new Rectangle(cell.X + 2, tileRect.Bottom + 4, cell.Width - 4, Math.Max(18, cell.Bottom - tileRect.Bottom - 4));
            using (var brush = new SolidBrush(palette.TextSoft))
                g.DrawString(item.Title ?? item.Domain ?? "", _labelFont, brush, labelRect, _wrap);
        }

        private Image LoadIcon(WidgetIndexItem item)
        {
            if (!string.IsNullOrWhiteSpace(item.IconFile))
            {
                try
                {
                    var path = Path.Combine(_paths.IconDir, Path.GetFileName(item.IconFile));
                    if (File.Exists(path))
                    {
                        Image existing;
                        if (!_customIcons.TryGetValue(path, out existing))
                        {
                            using (var image = Image.FromFile(path)) existing = new Bitmap(image);
                            _customIcons[path] = existing;
                        }
                        return existing;
                    }
                }
                catch
                {
                    /* fall through to favicon */
                }
            }
            return _favicons.Get(item.FaviconKey);
        }

        private void DrawPageBar(Graphics g, WidgetPalette palette)
        {
            if (_items.Count <= PageSize) return;
            var y = Height - 16;
            var left = new Rectangle(10, y - 8, 22, 22);
            var right = new Rectangle(Width - 32, y - 8, 22, 22);
            using (var brush = new SolidBrush(palette.Muted))
            {
                g.DrawString("‹", _labelFont, brush, left, _center);
                g.DrawString("›", _labelFont, brush, right, _center);
            }
            using (var brush = new SolidBrush(palette.TextSoft))
                g.DrawString((_page + 1) + " / " + PageCount, _labelFont, brush,
                    new Rectangle(36, y - 8, Width - 72, 22), _center);
        }

        private int HitItem(Point point)
        {
            var top = 8;
            var bottom = Height - PageBarHeight - 4;
            var cellWidth = Math.Max(40, (Width - 16) / Columns);
            var cellHeight = Math.Max(50, (bottom - top) / Rows);
            var col = (point.X - 8) / cellWidth;
            var row = (point.Y - top) / cellHeight;
            if (col < 0 || col >= Columns || row < 0 || row >= Rows) return -1;
            var index = _page * PageSize + row * Columns + col;
            return index >= 0 && index < _items.Count ? index : -1;
        }

        protected override void OnMouseMove(MouseEventArgs e)
        {
            base.OnMouseMove(e);
            var next = HitItem(e.Location);
            if (next != _hover)
            {
                _hover = next;
                Invalidate();
            }
        }

        protected override void OnMouseLeave(EventArgs e)
        {
            base.OnMouseLeave(e);
            if (_hover != -1)
            {
                _hover = -1;
                Invalidate();
            }
        }

        protected override void OnMouseClick(MouseEventArgs e)
        {
            base.OnMouseClick(e);
            if (e.Button == MouseButtons.Right)
            {
                var index = HitItem(e.Location);
                if (index >= 0)
                {
                    var handler = ContextRequested;
                    if (handler != null) handler(_items[index], e.Location);
                }
                return;
            }
            if (e.Button != MouseButtons.Left) return;
            if (_items.Count > PageSize && e.Y >= Height - 30)
            {
                if (e.X < Width / 2 && _page > 0) ChangePage(_page - 1);
                else if (e.X >= Width / 2 && _page < PageCount - 1) ChangePage(_page + 1);
                Invalidate();
                return;
            }
            var item = HitItem(e.Location);
            if (item >= 0)
            {
                var handler = OpenRequested;
                if (handler != null) handler(_items[item]);
            }
        }

        protected override void OnMouseWheel(MouseEventArgs e)
        {
            base.OnMouseWheel(e);
            if (_items.Count <= PageSize) return;
            var next = _page + (e.Delta < 0 ? 1 : -1);
            next = Math.Max(0, Math.Min(PageCount - 1, next));
            if (next != _page)
            {
                ChangePage(next);
                Invalidate();
            }
        }

        protected override bool IsInputKey(Keys keyData)
        {
            if (keyData == Keys.Left || keyData == Keys.Right) return true;
            return base.IsInputKey(keyData);
        }

        protected override void OnKeyDown(KeyEventArgs e)
        {
            base.OnKeyDown(e);
            if (e.KeyCode == Keys.Left && _page > 0)
            {
                ChangePage(_page - 1);
                Invalidate();
                e.Handled = true;
            }
            else if (e.KeyCode == Keys.Right && _page < PageCount - 1)
            {
                ChangePage(_page + 1);
                Invalidate();
                e.Handled = true;
            }
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                _labelFont.Dispose();
                _smallFont.Dispose();
                _fallbackFont.Dispose();
                _center.Dispose();
                _wrap.Dispose();
                foreach (var image in _customIcons.Values) image.Dispose();
                _customIcons.Clear();
            }
            base.Dispose(disposing);
        }
    }
}
