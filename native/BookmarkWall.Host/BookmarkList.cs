using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.Linq;
using System.Windows.Forms;

namespace BookmarkWall.Host
{
    internal sealed class BookmarkList : Control
    {
        private readonly FaviconCache _favicons;
        private List<WidgetIndexItem> _items = new List<WidgetIndexItem>();
        private int _scroll;
        private int _hover = -1;
        private int _selected = -1;
        private readonly Font _smallFont = new Font("Segoe UI", 8.5f);
        private readonly Font _iconFont = new Font("Segoe UI", 10f, FontStyle.Bold);
        private readonly Font _starFont = new Font("Segoe UI", 9f, FontStyle.Bold);
        private readonly StringFormat _ellipsis = new StringFormat { Trimming = StringTrimming.EllipsisCharacter, FormatFlags = StringFormatFlags.NoWrap, LineAlignment = StringAlignment.Center };
        private readonly StringFormat _center = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center };
        private const int RowHeight = 46;

        public event Action<WidgetIndexItem> OpenRequested;
        public event Action<WidgetIndexItem, Point> ContextRequested;
        public bool OpenOnSingleClick { get; set; }

        public BookmarkList(FaviconCache favicons)
        {
            _favicons = favicons;
            DoubleBuffered = true;
            TabStop = true;
            BackColor = Color.FromArgb(13, 20, 34);
            ForeColor = Color.FromArgb(233, 238, 251);
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.ResizeRedraw, true);
        }

        public IList<WidgetIndexItem> Items
        {
            get { return _items; }
        }

        public WidgetIndexItem SelectedItem
        {
            get { return _selected >= 0 && _selected < _items.Count ? _items[_selected] : null; }
        }

        public void SetItems(List<WidgetIndexItem> items)
        {
            _items = items ?? new List<WidgetIndexItem>();
            _scroll = 0;
            _selected = _items.Count > 0 ? 0 : -1;
            _hover = -1;
            Invalidate();
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
            g.Clear(BackColor);
            if (_items.Count == 0)
            {
                TextRenderer.DrawText(g, "没有匹配的书签", Font, new Rectangle(0, 32, Width, 30),
                    Color.FromArgb(126, 139, 161), TextFormatFlags.HorizontalCenter);
                return;
            }
            var first = Math.Max(0, _scroll / RowHeight);
            var last = Math.Min(_items.Count - 1, first + Height / RowHeight + 1);
            for (var i = first; i <= last; i++)
            {
                var y = i * RowHeight - _scroll;
                if (y > Height) break;
                DrawRow(g, _items[i], i, new Rectangle(0, y, Width, RowHeight));
            }
        }

        private void DrawRow(Graphics g, WidgetIndexItem item, int index, Rectangle row)
        {
            var selected = index == _selected;
            var hover = index == _hover;
            if (selected || hover)
            {
                using (var brush = new SolidBrush(selected ? Color.FromArgb(32, 74, 125) : Color.FromArgb(22, 34, 55)))
                {
                    using (var path = RoundRect(new Rectangle(row.X + 5, row.Y + 2, row.Width - 10, row.Height - 4), 8))
                    {
                        g.FillPath(brush, path);
                    }
                }
            }

            var iconRect = new Rectangle(row.X + 12, row.Y + 10, 26, 26);
            using (var path = RoundRect(iconRect, 7))
            using (var brush = new SolidBrush(Color.FromArgb(238, 243, 251)))
            {
                g.FillPath(brush, path);
            }
            var icon = _favicons.Get(item.FaviconKey);
            if (icon != null)
            {
                g.DrawImage(icon, iconRect.X + 4, iconRect.Y + 4, 18, 18);
            }
            else
            {
                var letter = string.IsNullOrWhiteSpace(item.Domain) ? "?" : item.Domain.Substring(0, 1).ToUpperInvariant();
                using (var brush = new SolidBrush(Color.FromArgb(45, 84, 160)))
                    g.DrawString(letter, _iconFont, brush, iconRect, _center);
            }

            using (var brush = new SolidBrush(Color.FromArgb(226, 235, 249)))
                g.DrawString(item.Title ?? "", Font, brush, new RectangleF(row.X + 48, row.Y + 7, row.Width - 92, 20), _ellipsis);

            var sub = string.IsNullOrWhiteSpace(item.Domain) ? (item.Url ?? "") : item.Domain;
            var tags = item.Tags != null && item.Tags.Count > 0 ? "  ·  " + string.Join(" / ", item.Tags.Take(2)) : "";
            using (var brush = new SolidBrush(Color.FromArgb(140, 154, 178)))
                g.DrawString(sub + tags, _smallFont, brush, new RectangleF(row.X + 48, row.Y + 25, row.Width - 92, 15), _ellipsis);

            if (item.Pinned)
            {
                using (var brush = new SolidBrush(Color.FromArgb(251, 191, 36)))
                    g.DrawString("★", _starFont, brush, new RectangleF(row.Right - 30, row.Y + 14, 18, 18), _center);
            }
        }

        protected override void OnMouseMove(MouseEventArgs e)
        {
            base.OnMouseMove(e);
            var index = (e.Y + _scroll) / RowHeight;
            if (index != _hover && index >= 0 && index < _items.Count)
            {
                _hover = index;
                Invalidate();
            }
        }

        protected override void OnMouseLeave(EventArgs e)
        {
            _hover = -1;
            Invalidate();
            base.OnMouseLeave(e);
        }

        protected override void OnMouseDown(MouseEventArgs e)
        {
            base.OnMouseDown(e);
            Focus();
            var index = (e.Y + _scroll) / RowHeight;
            if (index >= 0 && index < _items.Count)
            {
                _selected = index;
                Invalidate();
                if (e.Button == MouseButtons.Right)
                {
                    var handler = ContextRequested;
                    if (handler != null) handler(_items[index], e.Location);
                }
            }
        }

        protected override void OnMouseClick(MouseEventArgs e)
        {
            base.OnMouseClick(e);
            if (!OpenOnSingleClick || e.Button != MouseButtons.Left) return;
            var item = SelectedItem;
            if (item != null)
            {
                var handler = OpenRequested;
                if (handler != null) handler(item);
            }
        }

        protected override void OnMouseDoubleClick(MouseEventArgs e)
        {
            base.OnMouseDoubleClick(e);
            if (OpenOnSingleClick) return;
            var item = SelectedItem;
            if (item != null && e.Button == MouseButtons.Left)
            {
                var handler = OpenRequested;
                if (handler != null) handler(item);
            }
        }

        protected override void OnMouseWheel(MouseEventArgs e)
        {
            base.OnMouseWheel(e);
            var max = Math.Max(0, _items.Count * RowHeight - Height);
            _scroll = Math.Max(0, Math.Min(max, _scroll - e.Delta));
            Invalidate();
        }

        protected override bool IsInputKey(Keys keyData)
        {
            if (keyData == Keys.Up || keyData == Keys.Down || keyData == Keys.Enter) return true;
            return base.IsInputKey(keyData);
        }

        protected override void OnKeyDown(KeyEventArgs e)
        {
            base.OnKeyDown(e);
            if (e.KeyCode == Keys.Down && _selected < _items.Count - 1)
            {
                _selected++;
                EnsureVisible();
                Invalidate();
                e.Handled = true;
            }
            else if (e.KeyCode == Keys.Up && _selected > 0)
            {
                _selected--;
                EnsureVisible();
                Invalidate();
                e.Handled = true;
            }
            else if (e.KeyCode == Keys.Enter && SelectedItem != null)
            {
                var handler = OpenRequested;
                if (handler != null) handler(SelectedItem);
                e.Handled = true;
            }
        }

        private void EnsureVisible()
        {
            var top = _selected * RowHeight;
            if (top < _scroll) _scroll = top;
            if (top + RowHeight > _scroll + Height) _scroll = top + RowHeight - Height;
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                _smallFont.Dispose();
                _iconFont.Dispose();
                _starFont.Dispose();
                _ellipsis.Dispose();
                _center.Dispose();
            }
            base.Dispose(disposing);
        }

        internal static GraphicsPath RoundRect(Rectangle bounds, int radius)
        {
            var path = new GraphicsPath();
            var diameter = radius * 2;
            path.AddArc(bounds.X, bounds.Y, diameter, diameter, 180, 90);
            path.AddArc(bounds.Right - diameter, bounds.Y, diameter, diameter, 270, 90);
            path.AddArc(bounds.Right - diameter, bounds.Bottom - diameter, diameter, diameter, 0, 90);
            path.AddArc(bounds.X, bounds.Bottom - diameter, diameter, diameter, 90, 90);
            path.CloseFigure();
            return path;
        }
    }
}
