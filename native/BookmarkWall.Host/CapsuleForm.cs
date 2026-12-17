using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Linq;
using System.Windows.Forms;

namespace BookmarkWall.Host
{
    internal sealed class CapsuleForm : Form
    {
        private readonly IndexStore _index;
        private readonly WidgetStateStore _state;
        private readonly HostSettings _settings;
        private readonly FaviconCache _favicons;
        private readonly HostActions _actions;
        private readonly Font _arrowFont = new Font("Segoe UI", 15f);
        private readonly Font _smallFont = new Font("Segoe UI", 8f);
        private bool _dragging;
        private bool _dragMoved;
        private ContextMenuStrip _activeMenu;
        public bool IsInteracting => _dragging || Capture || (_activeMenu != null && _activeMenu.Visible);
        private Point _dragStart;
        private Point _formStart;
        private List<WidgetIndexItem> _preview = new List<WidgetIndexItem>();
        private int _count;
        private bool _previewDirty = true;

        public CapsuleForm(
            IndexStore index,
            WidgetStateStore state,
            HostSettings settings,
            FaviconCache favicons,
            HostActions actions)
        {
            _index = index;
            _state = state;
            _settings = settings;
            _favicons = favicons;
            _actions = actions;
            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.Manual;
            ShowInTaskbar = false;
            TopMost = settings.Widget.AlwaysOnTop;
            BackColor = Color.FromArgb(13, 20, 34);
            DoubleBuffered = true;
            KeyPreview = true;
            Text = "书签墙 · 小组件";
            AutoScaleMode = AutoScaleMode.None;
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.ResizeRedraw, true);
            _index.Changed += OnIndexChanged;
            Load += (_, __) => ApplySettings();
            Shown += (_, __) =>
            {
                NativeMethods.ApplyRoundedCorners(Handle);
                NativeMethods.MakeToolWindow(Handle);
                EnsureVisible();
                NativeMethods.SetWindowPos(Handle, TopMost ? NativeMethods.HWND_TOPMOST : NativeMethods.HWND_NOTOPMOST,
                    0, 0, 0, 0, NativeMethods.SWP_NOMOVE | NativeMethods.SWP_NOSIZE);
            };
        }

        protected override bool ShowWithoutActivation
        {
            get { return true; }
        }

        protected override CreateParams CreateParams
        {
            get
            {
                var cp = base.CreateParams;
                cp.ExStyle |= NativeMethods.WS_EX_TOOLWINDOW;
                cp.ClassStyle |= 0x20000;
                return cp;
            }
        }

        public void ApplySettings()
        {
            if (TopMost != _settings.Widget.AlwaysOnTop) TopMost = _settings.Widget.AlwaysOnTop;
            var opacity = Math.Max(0.6, Math.Min(1, _settings.Widget.Opacity));
            if (Math.Abs(Opacity - opacity) > 0.001) Opacity = opacity;
            BackColor = WidgetPalette.Resolve(_settings.Widget.Theme).Background;
            if (_state.State.CollapsedStyle != _settings.Widget.CollapsedStyle) _state.SetStyle(_settings.Widget.CollapsedStyle);
            var rect = _state.State.Collapsed;
            MinimumSize = new Size(rect.Width, rect.Height);
            MaximumSize = new Size(rect.Width, rect.Height);
            var bounds = new Rectangle(rect.X, rect.Y, rect.Width, rect.Height);
            if (Bounds != bounds) Bounds = bounds;
            Invalidate();
        }

        private void EnsureVisible()
        {
            var area = Screen.FromControl(this).WorkingArea;
            var bounds = Bounds;
            if (bounds.Right > area.Right) bounds.X = area.Right - bounds.Width - 16;
            if (bounds.Bottom > area.Bottom) bounds.Y = area.Bottom - bounds.Height - 16;
            if (bounds.Left < area.Left) bounds.X = area.Left + 16;
            if (bounds.Top < area.Top) bounds.Y = area.Top + 16;
            if (bounds != Bounds)
            {
                Bounds = bounds;
                _state.SetBounds(bounds, true);
            }
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
            var palette = WidgetPalette.Resolve(_settings.Widget.Theme);
            using (var brush = new SolidBrush(palette.Background))
            using (var path = BookmarkList.RoundRect(new Rectangle(0, 0, Width - 1, Height - 1), 14))
            {
                g.FillPath(brush, path);
                using (var pen = new Pen(palette.Border, 1)) g.DrawPath(pen, path);
            }
            EnsurePreview();
            if (_state.State.CollapsedStyle == "icon") DrawIcon(g, palette);
            else DrawCapsule(g, palette);
        }

        private void DrawCapsule(Graphics g, WidgetPalette palette)
        {
            using (var brush = new LinearGradientBrush(new Rectangle(14, 14, 16, 16), palette.Accent, palette.Accent2, 45f))
            {
                g.FillEllipse(brush, new Rectangle(14, 14, 16, 16));
            }
            var x = 38;
            foreach (var item in _preview)
            {
                using (var brush = new SolidBrush(palette.Tile))
                using (var path = BookmarkList.RoundRect(new Rectangle(x, 10, 24, 24), 6))
                {
                    g.FillPath(brush, path);
                }
                var icon = _favicons.Get(item.FaviconKey);
                if (icon != null) g.DrawImage(icon, x + 4, 14, 16, 16);
                x += 26;
            }
            var count = _count;
            using (var brush = new SolidBrush(palette.Muted))
            using (var format = new StringFormat { LineAlignment = StringAlignment.Center, Trimming = StringTrimming.EllipsisCharacter, FormatFlags = StringFormatFlags.NoWrap })
            {
                g.DrawString(count + " 条", _smallFont, brush, new RectangleF(x + 2, 8, Width - x - 36, 28), format);
                g.DrawString("‹", _arrowFont, brush, new RectangleF(Width - 32, 6, 22, 30), format);
            }
        }

        private void DrawIcon(Graphics g, WidgetPalette palette)
        {
            var item = _preview.FirstOrDefault();
            using (var brush = new SolidBrush(palette.Tile))
            using (var path = BookmarkList.RoundRect(new Rectangle(8, 8, 40, 40), 10))
            {
                g.FillPath(brush, path);
            }
            if (item != null)
            {
                var icon = _favicons.Get(item.FaviconKey);
                if (icon != null) g.DrawImage(icon, 12, 12, 32, 32);
                else
                {
                    using (var brush = new SolidBrush(palette.Accent))
                    using (var format = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center })
                        g.DrawString("书", _arrowFont, brush, new RectangleF(8, 8, 40, 40), format);
                }
            }
            var count = _count;
            using (var brush = new SolidBrush(palette.Accent))
            {
                g.FillEllipse(brush, new Rectangle(Width - 25, Height - 24, 19, 19));
            }
            using (var brush = new SolidBrush(Color.White))
            using (var format = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center })
                g.DrawString(count > 99 ? "99+" : count.ToString(), _smallFont, brush, new RectangleF(Width - 27, Height - 24, 22, 19), format);
        }

        protected override void OnMouseDown(MouseEventArgs e)
        {
            base.OnMouseDown(e);
            if (e.Button == MouseButtons.Right)
            {
                ShowMenu(e.Location);
                return;
            }
            if (e.Button != MouseButtons.Left) return;
            _dragging = true;
            _dragMoved = false;
            _dragStart = Cursor.Position;
            _formStart = Location;
            Capture = true;
        }

        protected override void OnMouseMove(MouseEventArgs e)
        {
            base.OnMouseMove(e);
            if (!_dragging) return;
            var delta = new Size(Cursor.Position.X - _dragStart.X, Cursor.Position.Y - _dragStart.Y);
            if (!_dragMoved && (Math.Abs(delta.Width) > 4 || Math.Abs(delta.Height) > 4)) _dragMoved = true;
            if (_dragMoved) Location = new Point(_formStart.X + delta.Width, _formStart.Y + delta.Height);
        }

        protected override void OnMouseUp(MouseEventArgs e)
        {
            base.OnMouseUp(e);
            if (!_dragging) return;
            _dragging = false;
            Capture = false;
            if (_dragMoved)
            {
                Bounds = WidgetPlacement.Snap(Bounds);
                _state.SetBounds(Bounds, true);
            }
            else if (_actions.ExpandWidget != null) _actions.ExpandWidget();
        }

        protected override void OnKeyDown(KeyEventArgs e)
        {
            base.OnKeyDown(e);
            if (e.KeyCode == Keys.Escape && _actions.HideWidget != null) _actions.HideWidget();
            else if (e.KeyCode == Keys.Enter && _actions.ExpandWidget != null) _actions.ExpandWidget();
        }

        private void ShowMenu(Point location)
        {
            var menu = new ContextMenuStrip();
            menu.Items.Add("展开小窗口", null, (_, __) => { if (_actions.ExpandWidget != null) _actions.ExpandWidget(); });
            menu.Items.Add("快速搜索", null, (_, __) => { if (_actions.OpenQuick != null) _actions.OpenQuick(); });
            menu.Items.Add("打开完整书签墙", null, (_, __) => { if (_actions.OpenMain != null) _actions.OpenMain(); });
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("隐藏小组件", null, (_, __) => { if (_actions.HideWidget != null) _actions.HideWidget(); });
            menu.Items.Add("退出书签墙", null, (_, __) => { if (_actions.ExitHost != null) _actions.ExitHost(); });
            _activeMenu = menu;
            menu.Closed += (_, __) =>
            {
                if (_activeMenu == menu) _activeMenu = null;
                menu.Dispose();
            };
            menu.Show(this, location);
        }

        private void OnIndexChanged()
        {
            if (IsDisposed) return;
            if (InvokeRequired)
            {
                BeginInvoke(new Action(OnIndexChanged));
                return;
            }
            _previewDirty = true;
            if (Visible) Invalidate();
        }

        private void EnsurePreview()
        {
            if (!_previewDirty) return;
            _previewDirty = false;
            _preview = _index.Query("pinned", "all", null, "", false).Take(3).ToList();
            _count = _index.Index.Items.Count(i => !i.Hidden);
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                _index.Changed -= OnIndexChanged;
                _arrowFont.Dispose();
                _smallFont.Dispose();
            }
            base.Dispose(disposing);
        }
    }
}
