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
        private readonly Dictionary<string, DateTime> _missingCustomIcons = new Dictionary<string, DateTime>(StringComparer.OrdinalIgnoreCase);
        private int _page;
        private int _hover = -1;
        private readonly ToolTip _tip = new ToolTip();
        private WidgetGridLayout _layout = WidgetGridLayout.ForSize(new Size(400, 261));
        private int _anchor;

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
            get { return Math.Max(1, (_items.Count + _layout.Capacity - 1) / _layout.Capacity); }
        }

        public int PageIndex
        {
            get { return _page; }
        }

        public void SetItems(List<WidgetIndexItem> items, int page = 0)
        {
            _items = items ?? new List<WidgetIndexItem>();
            _layout = WidgetGridLayout.ForSize(ClientSize);
            _page = Math.Max(0, Math.Min(PageCount - 1, page));
            _anchor = _page * _layout.Capacity;
            _hover = -1;
            Invalidate();
        }

        private void ChangePage(int page)
        {
            var next = Math.Max(0, Math.Min(PageCount - 1, page));
            if (next == _page) return;
            _page = next;
            _anchor = _page * _layout.Capacity;
            _hover = -1;
            PageChanged?.Invoke(_page);
            Invalidate();
        }

        public void ApplySettings()
        {
            Invalidate();
        }

        public void InvalidateCustomIcons()
        {
            foreach (var image in _customIcons.Values) image.Dispose();
            _customIcons.Clear();
            _missingCustomIcons.Clear();
            Invalidate();
        }

        private WidgetPalette Palette
        {
            get { return WidgetPalette.Resolve(_settings == null ? "system" : _settings.Theme); }
        }

        private Rectangle Cell(int index)
        {
            return _layout.Cell(index % _layout.Columns, index / _layout.Columns);
        }

        protected override void OnResize(EventArgs e)
        {
            base.OnResize(e);
            var next = WidgetGridLayout.ForSize(ClientSize);
            var changed = next.Columns != _layout.Columns || next.Rows != _layout.Rows;
            _layout = next;
            if (changed && _items != null && _items.Count > 0)
            {
                _page = WidgetGridLayout.PageForAnchor(_anchor, _items.Count, _layout.Capacity);
                _hover = -1;
                _tip.SetToolTip(this, "");
                PageChanged?.Invoke(_page);
            }
        }

        private int IconSize(Rectangle cell)
        {
            var scale = _settings?.IconSize == "small" ? 0.40 : _settings?.IconSize == "large" ? 0.68 : 0.56;
            var size = (int)Math.Min((cell.Width - 8) * scale, cell.Height - 44);
            return Math.Max(16, Math.Min(76, size));
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            var palette = Palette;
            using (var background = new SolidBrush(palette.Background))
                g.FillRectangle(background, e.ClipRectangle);
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
            g.InterpolationMode = InterpolationMode.HighQualityBilinear;
            if (_items.Count == 0)
            {
                using (var brush = new SolidBrush(palette.Muted))
                    g.DrawString("没有匹配的书签", _labelFont, brush, new RectangleF(0, 24, Width, 40), _center);
                return;
            }

            var first = _page * _layout.Capacity;
            for (var i = 0; i < _layout.Capacity && first + i < _items.Count; i++)
            {
                var index = first + i;
                var cell = Cell(i);
                if (!cell.IntersectsWith(e.ClipRectangle)) continue;
                DrawItem(g, palette, _items[index], index, cell, IconSize(cell), index == _hover);
            }
            if (e.ClipRectangle.Bottom >= Height - WidgetGridLayout.PageBarHeight)
                DrawPageBar(g, palette);
        }

        private void DrawItem(Graphics g, WidgetPalette palette, WidgetIndexItem item, int index, Rectangle cell, int tile, bool hover)
        {
            using (var path = BookmarkList.RoundRect(cell, 12))
            using (var brush = new SolidBrush(hover ? palette.Hover : palette.Background2))
            using (var pen = new Pen(palette.Border, 1))
            {
                g.FillPath(brush, path);
                g.DrawPath(pen, path);
            }
            var labelHeight = Math.Min(40, Math.Max(18, cell.Height - tile - 12));
            var tileTop = cell.Y + Math.Max(4, (cell.Height - tile - labelHeight - 3) / 2);
            var tileRect = new Rectangle(cell.X + (cell.Width - tile) / 2, tileTop, tile, tile);
            using (var path = BookmarkList.RoundRect(tileRect, Math.Max(8, tile / 4)))
            using (var brush = new SolidBrush(palette.Tile))
                g.FillPath(brush, path);
            var icon = LoadIcon(item);
            if (icon != null)
            {
                var inset = Math.Max(5, tile / 6);
                var size = tile - inset * 2;
                g.DrawImage(icon, new Rectangle(tileRect.X + inset, tileRect.Y + inset, size, size));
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
            var labelRect = new Rectangle(cell.X + 4, tileRect.Bottom + 3, cell.Width - 8, labelHeight);
            TextRenderer.DrawText(g, item.Title ?? item.Domain ?? "", _labelFont, labelRect, palette.Text,
                TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter |
                TextFormatFlags.EndEllipsis | TextFormatFlags.WordBreak | TextFormatFlags.NoPadding);
        }

        private Image LoadIcon(WidgetIndexItem item)
        {
            if (!string.IsNullOrWhiteSpace(item.IconFile))
            {
                try
                {
                    var path = Path.Combine(_paths.IconDir, Path.GetFileName(item.IconFile));
                    if (_customIcons.TryGetValue(path, out var existing)) return existing;
                    if ((!_missingCustomIcons.TryGetValue(path, out var retryAt) || DateTime.UtcNow >= retryAt) && File.Exists(path))
                    {
                        if (_customIcons.Count >= 128) InvalidateCustomIcons();
                        using (var image = Image.FromFile(path)) existing = new Bitmap(image);
                        _customIcons[path] = existing;
                        _missingCustomIcons.Remove(path);
                        return existing;
                    }
                    if (_missingCustomIcons.Count >= 256) _missingCustomIcons.Clear();
                    if (!_missingCustomIcons.ContainsKey(path) || DateTime.UtcNow >= _missingCustomIcons[path])
                        _missingCustomIcons[path] = DateTime.UtcNow.AddSeconds(15);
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
            var y = Height - 17;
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
            for (var i = 0; i < _layout.Capacity; i++)
            {
                if (!Cell(i).Contains(point)) continue;
                var index = _page * _layout.Capacity + i;
                return index < _items.Count ? index : -1;
            }
            return -1;
        }

        protected override void OnMouseMove(MouseEventArgs e)
        {
            base.OnMouseMove(e);
            var next = HitItem(e.Location);
            if (next != _hover)
            {
                var previous = _hover;
                _hover = next;
                var item = next >= 0 ? _items[next] : null;
                _tip.SetToolTip(this, item == null ? "" : (item.Title ?? "") + "\n" + (item.Domain ?? ""));
                if (previous >= 0) Invalidate(Cell(previous - _page * _layout.Capacity));
                if (next >= 0) Invalidate(Cell(next - _page * _layout.Capacity));
            }
        }

        protected override void OnMouseLeave(EventArgs e)
        {
            base.OnMouseLeave(e);
            if (_hover != -1)
            {
                var previous = _hover;
                _hover = -1;
                _tip.SetToolTip(this, "");
                Invalidate(Cell(previous - _page * _layout.Capacity));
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
            if (PageCount > 1 && e.Y >= Height - WidgetGridLayout.PageBarHeight)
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
            if (PageCount <= 1) return;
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
                _tip.Dispose();
                _labelFont.Dispose();
                _smallFont.Dispose();
                _fallbackFont.Dispose();
                _center.Dispose();
                _wrap.Dispose();
                foreach (var image in _customIcons.Values) image.Dispose();
                _customIcons.Clear();
                _missingCustomIcons.Clear();
            }
            base.Dispose(disposing);
        }
    }
}
