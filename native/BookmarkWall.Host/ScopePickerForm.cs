using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Linq;
using System.Windows.Forms;

namespace BookmarkWall.Host
{
    internal sealed class ScopePickerForm : Form
    {
        private readonly List<FilterOption> _options;
        private readonly FilterOption _current;
        private readonly Func<WidgetPalette> _palette;
        private readonly TextBox _search;
        private readonly ListBox _results;
        private readonly WidgetButton[] _tabs;
        private readonly Label _empty;
        private readonly Font _rowFont = new Font("Segoe UI", 9.5f);
        private readonly Font _smallFont = new Font("Segoe UI", 8f);
        private string _category = "all";
        private bool _shown;
        public event Action<FilterOption> Picked;

        public ScopePickerForm(IEnumerable<FilterOption> options, FilterOption current, Func<WidgetPalette> palette)
        {
            _options = options.ToList();
            _current = current;
            _palette = palette;
            var p = palette();
            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.Manual;
            ShowInTaskbar = false;
            KeyPreview = true;
            DoubleBuffered = true;
            BackColor = p.Background;
            ClientSize = new Size(326, 350);
            Text = "筛选范围";

            _search = new TextBox
            {
                BorderStyle = BorderStyle.None, BackColor = p.Background2, ForeColor = p.Text,
                Font = _rowFont, AccessibleName = "搜索筛选范围"
            };
            _search.SetBounds(22, 43, 282, 23);
            _search.TextChanged += (_, __) => RefreshResults();
            Controls.Add(_search);

            var categories = new[] { "all", "tag", "folder", "collection" };
            var labels = new[] { "全部", "标签", "文件夹", "集合" };
            _tabs = new WidgetButton[categories.Length];
            for (var i = 0; i < categories.Length; i++)
            {
                var category = categories[i];
                var tab = new WidgetButton(palette) { Text = labels[i], Font = _smallFont };
                tab.SetBounds(12 + i * 76, 77, 72, 27);
                tab.Click += (_, __) => { _category = category; RefreshResults(); _search.Focus(); };
                _tabs[i] = tab;
                Controls.Add(tab);
            }

            _results = new ListBox
            {
                BorderStyle = BorderStyle.None, DrawMode = DrawMode.OwnerDrawFixed, ItemHeight = 34,
                BackColor = p.Background, ForeColor = p.Text, IntegralHeight = false,
                Font = _rowFont, AccessibleName = "筛选范围列表"
            };
            _results.SetBounds(12, 113, 302, 223);
            _results.DrawItem += DrawResult;
            _results.MouseClick += (_, e) =>
            {
                var index = _results.IndexFromPoint(e.Location);
                if (e.Button == MouseButtons.Left && index >= 0 && _results.GetItemRectangle(index).Contains(e.Location))
                    Pick(index);
            };
            Controls.Add(_results);
            _empty = new Label
            {
                Text = "没有匹配的范围", ForeColor = p.Muted, BackColor = p.Background,
                TextAlign = ContentAlignment.MiddleCenter, Font = _smallFont
            };
            _empty.SetBounds(12, 130, 302, 42);
            Controls.Add(_empty);
            _empty.BringToFront();
            RefreshResults();
            Shown += (_, __) =>
            {
                _shown = true;
                NativeMethods.SetCueBanner(_search.Handle, "搜索标签、文件夹或集合");
                _search.Focus();
            };
        }

        internal static List<FilterOption> Filter(IEnumerable<FilterOption> options, string category, string query)
        {
            var text = (query ?? "").Trim();
            return options.Where(option =>
                (category == "all" || option.Kind == category || (category == "folder" && option.Kind == "localfolder")) &&
                (text.Length == 0 || (option.Label ?? "").IndexOf(text, StringComparison.CurrentCultureIgnoreCase) >= 0))
                .ToList();
        }

        public void FitToArea(Rectangle area)
        {
            ClientSize = new Size(Math.Max(1, Math.Min(326, area.Width - 8)),
                Math.Max(1, Math.Min(350, area.Height - 8)));
            _search.SetBounds(22, 43, Math.Max(1, ClientSize.Width - 44), 23);
            var tabWidth = Math.Max(1, (ClientSize.Width - 36) / 4);
            for (var i = 0; i < _tabs.Length; i++)
                _tabs[i].SetBounds(12 + i * (tabWidth + 4), 77, tabWidth, 27);
            _results.SetBounds(12, 113, Math.Max(1, ClientSize.Width - 24), Math.Max(1, ClientSize.Height - 127));
            _empty.SetBounds(12, 130, Math.Max(1, ClientSize.Width - 24), 42);
        }

        private void RefreshResults()
        {
            if (_results == null || _tabs == null || _empty == null) return;
            var categories = new[] { "all", "tag", "folder", "collection" };
            for (var i = 0; i < _tabs.Length; i++) _tabs[i].Selected = categories[i] == _category;
            var matches = Filter(_options, _category, _search.Text);
            _results.BeginUpdate();
            try
            {
                _results.Items.Clear();
                _results.Items.AddRange(matches.Cast<object>().ToArray());
                if (matches.Count > 0)
                {
                    var selected = matches.FindIndex(o => _current != null && o.Kind == _current.Kind && o.Id == _current.Id);
                    _results.SelectedIndex = selected >= 0 ? selected : 0;
                }
                _empty.Visible = matches.Count == 0;
            }
            finally { _results.EndUpdate(); }
        }

        private void DrawResult(object sender, DrawItemEventArgs e)
        {
            if (e.Index < 0 || e.Index >= _results.Items.Count) return;
            var option = (FilterOption)_results.Items[e.Index];
            var p = _palette();
            var selected = (e.State & DrawItemState.Selected) != 0;
            using (var fill = new SolidBrush(selected ? p.Hover : p.Background))
                e.Graphics.FillRectangle(fill, e.Bounds);
            var name = option.Label ?? "";
            var colon = name.IndexOf('：');
            var detail = colon >= 0 ? name.Substring(0, colon) : "范围";
            if (colon >= 0) name = name.Substring(colon + 1);
            var current = _current != null && option.Kind == _current.Kind && option.Id == _current.Id;
            TextRenderer.DrawText(e.Graphics, name, _rowFont,
                new Rectangle(e.Bounds.X + 8, e.Bounds.Y, Math.Max(20, e.Bounds.Width - 76), e.Bounds.Height),
                p.Text, TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis | TextFormatFlags.SingleLine);
            TextRenderer.DrawText(e.Graphics, current ? "✓ " + detail : detail, _smallFont,
                new Rectangle(e.Bounds.Right - 65, e.Bounds.Y, 59, e.Bounds.Height), p.Muted,
                TextFormatFlags.Right | TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis | TextFormatFlags.SingleLine);
        }

        private void Pick(int index)
        {
            if (index < 0 || index >= _results.Items.Count) return;
            var option = (FilterOption)_results.Items[index];
            Picked?.Invoke(option);
            Close();
        }

        protected override bool ProcessCmdKey(ref Message msg, Keys keyData)
        {
            // Single-line text boxes can treat Enter and Escape as dialog keys.
            if (keyData == Keys.Escape) { Close(); return true; }
            if (keyData == Keys.Enter && (_search.Focused || _results.Focused))
            {
                Pick(_results.SelectedIndex);
                return true;
            }
            if (_search.Focused && _results.Items.Count > 0 && (keyData == Keys.Down || keyData == Keys.Up))
            {
                var step = keyData == Keys.Down ? 1 : -1;
                _results.SelectedIndex = Math.Max(0, Math.Min(_results.Items.Count - 1, _results.SelectedIndex + step));
                return true;
            }
            return base.ProcessCmdKey(ref msg, keyData);
        }

        protected override void OnKeyDown(KeyEventArgs e)
        {
            if (e.KeyCode == Keys.Escape) { e.SuppressKeyPress = true; Close(); return; }
            if (e.KeyCode == Keys.Enter && (_search.Focused || _results.Focused))
            {
                e.SuppressKeyPress = true;
                Pick(_results.SelectedIndex);
                return;
            }
            if (_search.Focused && (e.KeyCode == Keys.Down || e.KeyCode == Keys.Up) && _results.Items.Count > 0)
            {
                var step = e.KeyCode == Keys.Down ? 1 : -1;
                _results.SelectedIndex = Math.Max(0, Math.Min(_results.Items.Count - 1, _results.SelectedIndex + step));
                e.SuppressKeyPress = true;
                return;
            }
            base.OnKeyDown(e);
        }

        protected override void OnDeactivate(EventArgs e)
        {
            base.OnDeactivate(e);
            if (_shown && Visible) Close();
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            var p = _palette();
            using (var pen = new Pen(p.Border)) e.Graphics.DrawRectangle(pen, 0, 0, Width - 1, Height - 1);
            using (var fill = new SolidBrush(p.Background2))
            using (var shape = BookmarkList.RoundRect(new Rectangle(12, 35, Width - 24, 36), 8))
                e.Graphics.FillPath(fill, shape);
            TextRenderer.DrawText(e.Graphics, "筛选范围", _rowFont, new Rectangle(14, 5, 180, 26), p.Text,
                TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine);
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing) { _rowFont.Dispose(); _smallFont.Dispose(); }
            base.Dispose(disposing);
        }
    }
}
