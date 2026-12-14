using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;

namespace BookmarkWall.Host
{
    internal sealed class QuickPanelForm : Form
    {
        private readonly IndexStore _index;
        private readonly CommandQueue _commands;
        private readonly FaviconCache _favicons;
        private readonly TextBox _search;
        private readonly BookmarkList _list;
        private readonly Label _hint;
        private readonly Timer _timer;
        private bool _closing;

        public QuickPanelForm(IndexStore index, CommandQueue commands, FaviconCache favicons)
        {
            _index = index;
            _commands = commands;
            _favicons = favicons;
            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.CenterScreen;
            ShowInTaskbar = false;
            TopMost = true;
            BackColor = Color.FromArgb(13, 20, 34);
            ForeColor = Color.FromArgb(233, 238, 251);
            DoubleBuffered = true;
            KeyPreview = true;
            Text = "快速搜索";
            Size = new Size(680, 470);
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.ResizeRedraw, true);

            _search = new TextBox
            {
                BorderStyle = BorderStyle.None,
                BackColor = Color.FromArgb(22, 32, 49),
                ForeColor = Color.FromArgb(233, 238, 251),
                Font = new Font("Segoe UI", 15f),
                TabStop = true
            };
            _search.TextChanged += (_, __) =>
            {
                _timer.Stop();
                _timer.Start();
            };
            _search.KeyDown += (_, e) =>
            {
                if (e.KeyCode == Keys.Escape) { ClosePanel(); e.Handled = true; }
                else if (e.KeyCode == Keys.Down) { _list.Focus(); e.Handled = true; }
            };
            Controls.Add(_search);

            _list = new BookmarkList(favicons) { OpenOnSingleClick = true };
            _list.OpenRequested += item =>
            {
                _commands.Enqueue(item, "opened");
                NativeMethods.OpenUrl(item.Url);
                ClosePanel();
            };
            _list.KeyDown += (_, e) =>
            {
                if (e.KeyCode == Keys.Escape) { ClosePanel(); e.Handled = true; }
            };
            Controls.Add(_list);

            _hint = new Label
            {
                AutoSize = false,
                ForeColor = Color.FromArgb(118, 132, 153),
                Font = new Font("Segoe UI", 8f),
                Text = "↑↓ 选择    Enter 打开    Esc 关闭",
                TextAlign = ContentAlignment.MiddleLeft
            };
            Controls.Add(_hint);

            _timer = new Timer { Interval = 120 };
            _timer.Tick += (_, __) =>
            {
                _timer.Stop();
                RefreshResults();
            };
            Load += (_, __) => RefreshResults();
            Shown += (_, __) =>
            {
                NativeMethods.ApplyRoundedCorners(Handle);
                NativeMethods.MakeToolWindow(Handle);
                NativeMethods.SetCueBanner(_search.Handle, "搜索书签、标签、文件夹…");
                _search.Focus();
            };
            Deactivate += (_, __) => ClosePanel();
        }

        protected override bool ShowWithoutActivation
        {
            get { return false; }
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

        public void RefreshResults()
        {
            var items = _index.Query("recent", "all", null, _search.Text, false);
            _commands.ApplyTo(items);
            _list.SetItems(items);
            _hint.Text = items.Count + " 个结果    ·    ↑↓ 选择    Enter 打开    Esc 关闭";
            LayoutChildren();
        }

        public void ClosePanel()
        {
            if (_closing) return;
            _closing = true;
            Close();
        }

        protected override void OnShown(EventArgs e)
        {
            base.OnShown(e);
            LayoutChildren();
        }

        protected override void OnResize(EventArgs e)
        {
            base.OnResize(e);
            LayoutChildren();
        }

        private void LayoutChildren()
        {
            if (_search == null) return;
            _search.SetBounds(22, 18, ClientSize.Width - 44, 34);
            _list.SetBounds(8, 68, ClientSize.Width - 16, ClientSize.Height - 108);
            _hint.SetBounds(18, ClientSize.Height - 30, ClientSize.Width - 36, 20);
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            using (var brush = new SolidBrush(Color.FromArgb(13, 20, 34)))
            using (var path = BookmarkList.RoundRect(new Rectangle(0, 0, Width - 1, Height - 1), 16))
            {
                g.FillPath(brush, path);
                using (var pen = new Pen(Color.FromArgb(56, 72, 98), 1)) g.DrawPath(pen, path);
            }
            using (var pen = new Pen(Color.FromArgb(30, 42, 62), 1))
            {
                g.DrawLine(pen, 0, 62, Width, 62);
                g.DrawLine(pen, 0, Height - 38, Width, Height - 38);
            }
        }

        protected override void OnKeyDown(KeyEventArgs e)
        {
            base.OnKeyDown(e);
            if (e.KeyCode == Keys.Escape) ClosePanel();
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                _timer.Dispose();
            }
            base.Dispose(disposing);
        }
    }
}
