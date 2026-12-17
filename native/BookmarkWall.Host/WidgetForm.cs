using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.Linq;
using System.Windows.Forms;

namespace BookmarkWall.Host
{
    internal sealed class HostActions
    {
        public Action OpenMain { get; set; }
        public Action OpenQuick { get; set; }
        public Action ExpandWidget { get; set; }
        public Action CollapseWidget { get; set; }
        public Action HideWidget { get; set; }
        public Action ExitHost { get; set; }
        public Action OpenSettings { get; set; }
        public Action RefreshIndex { get; set; }
        public Action<bool> SetAlwaysOnTop { get; set; }
        public Func<string, bool> OpenBookmark { get; set; } = NativeMethods.OpenUrl;
    }

    internal sealed class FilterOption
    {
        public string Kind { get; set; }
        public string Id { get; set; }
        public string Label { get; set; }
        public override string ToString() { return Label; }
    }

    internal sealed class WidgetForm : Form
    {
        private readonly IndexStore _index;
        private readonly CommandQueue _commands;
        private readonly HostSettings _settings;
        private readonly WidgetStateStore _state;
        private readonly FaviconCache _favicons;
        private readonly HostActions _actions;
        private readonly TextBox _search;
        private readonly ComboBox _viewBox;
        private readonly ComboBox _filterBox;
        private readonly IconGrid _list;
        private readonly Label _status;
        private readonly WidgetButton[] _viewButtons;
        private readonly WidgetButton _scopeButton;
        private readonly Button _collapseButton;
        private readonly Button _pinButton;
        private readonly Button _mainButton;
        private readonly Button _closeButton;
        private readonly Button _settingsButton;
        private readonly Timer _searchTimer;
        private readonly Timer _stateTimer;
        private readonly Font _titleFont = new Font("Segoe UI", 10f, FontStyle.Bold);
        private readonly Font _smallFont = new Font("Segoe UI", 8f);
        private readonly Font _arrowFont = new Font("Segoe UI", 15f);
        private bool _expanded;
        private bool _changing;
        private bool _dragging;
        private bool _dragMoved;
        private bool _sizing;
        private bool _dataDirty;
        private ContextMenuStrip _activeMenu;
        private ScopePickerForm _scopePicker;
        public bool IsInteracting => _dragging || Capture || (_activeMenu != null && _activeMenu.Visible) ||
            (_scopePicker != null && !_scopePicker.IsDisposed && _scopePicker.Visible);
        private Point _dragStart;
        private Point _formStart;
        private string _view;
        private string _filterKind = "all";
        private string _filterId;
        private bool _includeHidden;
        private const int HeaderHeight = 46;

        public WidgetForm(
            IndexStore index,
            CommandQueue commands,
            HostSettings settings,
            WidgetStateStore state,
            FaviconCache favicons,
            HostActions actions)
        {
            _index = index;
            _commands = commands;
            _settings = settings;
            _state = state;
            _favicons = favicons;
            _actions = actions;
            var saved = state.State;
            _view = new[] { "pinned", "recent", "frequent", "all" }.Contains(saved.View) ? saved.View : settings.Widget.DefaultView;
            _filterKind = saved.FilterKind ?? "all";
            _filterId = saved.FilterId;
            _expanded = state.State.Display != "collapsed";

            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.Manual;
            ShowInTaskbar = false;
            TopMost = settings.Widget.AlwaysOnTop;
            BackColor = Color.FromArgb(13, 20, 34);
            ForeColor = Color.FromArgb(233, 238, 251);
            DoubleBuffered = true;
            KeyPreview = true;
            Text = "书签墙 · 小组件";
            AutoScaleMode = AutoScaleMode.None;
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.ResizeRedraw, true);

            _search = new TextBox
            {
                BorderStyle = BorderStyle.None,
                BackColor = Color.FromArgb(22, 32, 49),
                ForeColor = Color.FromArgb(233, 238, 251),
                Font = new Font("Segoe UI", 10f),
                TabStop = true
            };
            _search.Text = saved.Query ?? "";
            _search.AccessibleName = "搜索小组件书签";
            _search.TextChanged += (_, __) =>
            {
                _searchTimer.Stop();
                _searchTimer.Start();
                _state.State.Page = 0;
            };
            _search.KeyDown += OnSearchKeyDown;
            Controls.Add(_search);

            _viewBox = new ComboBox
            {
                DropDownStyle = ComboBoxStyle.DropDownList,
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(22, 32, 49),
                ForeColor = Color.FromArgb(220, 228, 242),
                Font = new Font("Segoe UI", 9f),
                TabStop = true
            };
            _viewBox.Items.AddRange(new object[]
            {
                new ViewOption("pinned", "置顶"),
                new ViewOption("recent", "最近"),
                new ViewOption("frequent", "常用"),
                new ViewOption("all", "全部")
            });
            _viewBox.SelectedIndexChanged += (_, __) =>
            {
                if (_changing) return;
                var selected = _viewBox.SelectedItem as ViewOption;
                if (selected == null) return;
                _view = selected.Id;
                UpdateNavigation();
                _state.State.Page = 0;
                RefreshData();
            };
            _viewBox.Visible = false;

            _filterBox = new ComboBox
            {
                DropDownStyle = ComboBoxStyle.DropDownList,
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(22, 32, 49),
                ForeColor = Color.FromArgb(220, 228, 242),
                Font = new Font("Segoe UI", 9f),
                TabStop = true
            };
            _filterBox.SelectedIndexChanged += (_, __) =>
            {
                if (_changing) return;
                var option = _filterBox.SelectedItem as FilterOption;
                if (option == null) return;
                _filterKind = option.Kind;
                UpdateNavigation();
                _filterId = option.Id;
                _includeHidden = option.Kind == "hidden";
                _state.State.Page = 0;
                RefreshData();
            };
            _filterBox.Visible = false;

            _viewButtons = new WidgetButton[4];
            var viewLabels = new[] { "置顶", "最近", "常用", "全部" };
            for (var i = 0; i < _viewButtons.Length; i++)
            {
                var indexOfView = i == 1 ? 1 : i == 2 ? 2 : i == 3 ? 3 : 0;
                var button = new WidgetButton(() => WidgetPalette.Resolve(_settings.Widget.Theme))
                {
                    Text = viewLabels[i], Font = new Font("Segoe UI", 9f), TabStop = true
                };
                button.Click += (_, __) => _viewBox.SelectedIndex = indexOfView;
                _viewButtons[i] = button;
                Controls.Add(button);
            }
            _scopeButton = new WidgetButton(() => WidgetPalette.Resolve(_settings.Widget.Theme))
            {
                Text = "全部范围 ▾", Font = new Font("Segoe UI", 9f), TabStop = true
            };
            _scopeButton.Click += (_, __) => ShowScopeMenu();
            Controls.Add(_scopeButton);

            _list = new IconGrid(favicons, index.Paths, settings.Widget);
            _list.OpenRequested += OnOpenRequested;
            _list.PageChanged += page =>
            {
                _state.State.Page = page;
                _stateTimer.Stop();
                _stateTimer.Start();
            };
            _list.ContextRequested += OnRowContext;
            _list.KeyDown += OnListKeyDown;
            Controls.Add(_list);

            _status = new Label
            {
                AutoSize = false,
                ForeColor = Color.FromArgb(118, 132, 153),
                BackColor = Color.Transparent,
                Font = new Font("Segoe UI", 8f),
                TextAlign = ContentAlignment.MiddleLeft
            };
            Controls.Add(_status);

            _collapseButton = MakeHeaderButton("−", "收起为挂件", (_, __) =>
            {
                if (_actions.CollapseWidget != null) _actions.CollapseWidget();
                else SetDisplay(false, true);
            });
            _pinButton = MakeHeaderButton("★", "切换窗口置顶", (_, __) =>
            {
                TopMost = !TopMost;
                if (_actions.SetAlwaysOnTop != null) _actions.SetAlwaysOnTop(TopMost);
                _pinButton.ForeColor = TopMost ? Color.FromArgb(251, 191, 36) : Color.FromArgb(139, 152, 174);
            });
            _mainButton = MakeHeaderButton("↗", "打开完整书签墙", (_, __) =>
            {
                if (_actions.OpenMain != null) _actions.OpenMain();
            });
            _closeButton = MakeHeaderButton("×", "隐藏小组件", (_, __) =>
            {
                if (_actions.HideWidget != null) _actions.HideWidget();
            });
            _settingsButton = MakeHeaderButton("⚙", "小组件设置", (_, __) => _actions.OpenSettings?.Invoke());
            Controls.Add(_settingsButton);
            Controls.Add(_collapseButton);
            Controls.Add(_pinButton);
            Controls.Add(_mainButton);
            Controls.Add(_closeButton);

            _searchTimer = new Timer { Interval = 160 };
            _searchTimer.Tick += (_, __) =>
            {
                _searchTimer.Stop();
                RefreshData();
            };
            _stateTimer = new Timer { Interval = 450 };
            _stateTimer.Tick += (_, __) =>
            {
                _stateTimer.Stop();
                if (_sizing || _dragging || !Visible) return;
                if (!_changing) _state.SetBounds(Bounds, !_expanded, false);
                _state.Save();
            };

            _index.Changed += OnIndexChanged;
            Load += (_, __) =>
            {
                _changing = true;
                var initialView = _view == "recent" ? 1 : _view == "frequent" ? 2 : _view == "all" ? 3 : 0;
                if (initialView < _viewBox.Items.Count) _viewBox.SelectedIndex = initialView;
                _changing = false;
                ApplySettings();
                SetDisplay(_expanded, false);
                BuildFilters();
                RefreshData();
            };
            Shown += (_, __) =>
            {
                NativeMethods.ApplyRoundedCorners(Handle);
                NativeMethods.MakeToolWindow(Handle);
                EnsureVisible();
                NativeMethods.SetWindowPos(Handle, TopMost ? NativeMethods.HWND_TOPMOST : NativeMethods.HWND_NOTOPMOST,
                    0, 0, 0, 0, NativeMethods.SWP_NOMOVE | NativeMethods.SWP_NOSIZE);
                NativeMethods.SetCueBanner(_search.Handle, "搜索书签、标签、文件夹…");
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

        public bool IsExpanded
        {
            get { return _expanded; }
        }

        public void PersistBounds()
        {
            SaveBounds();
        }

        private void EnsureVisible()
        {
            var screen = Screen.FromControl(this);
            var area = screen.WorkingArea;
            var bounds = Bounds;
            if (bounds.Right > area.Right) bounds.X = area.Right - bounds.Width - 16;
            if (bounds.Bottom > area.Bottom) bounds.Y = area.Bottom - bounds.Height - 16;
            if (bounds.Left < area.Left) bounds.X = area.Left + 16;
            if (bounds.Top < area.Top) bounds.Y = area.Top + 16;
            if (bounds != Bounds)
            {
                Bounds = bounds;
                _state.SetBounds(bounds, !_expanded);
            }
        }

        public void ApplySettings()
        {
            TopMost = _settings.Widget.AlwaysOnTop;
            Opacity = Math.Max(0.6, Math.Min(1, _settings.Widget.Opacity));
            if (_state.State.CollapsedStyle != _settings.Widget.CollapsedStyle)
            {
                _state.SetStyle(_settings.Widget.CollapsedStyle);
            }
            var palette = WidgetPalette.Resolve(_settings.Widget.Theme);
            BackColor = palette.Background;
            _search.BackColor = palette.Background2;
            _search.ForeColor = palette.Text;
            _viewBox.BackColor = palette.Background2;
            _viewBox.ForeColor = palette.Text;
            _filterBox.BackColor = palette.Background2;
            _filterBox.ForeColor = palette.Text;
            _status.ForeColor = palette.Muted;
            _list.BackColor = palette.Background;
            foreach (var button in new[] { _settingsButton, _mainButton, _collapseButton, _closeButton, _pinButton })
            {
                button.BackColor = palette.Background2;
                button.ForeColor = palette.TextSoft;
                button.FlatAppearance.MouseOverBackColor = palette.Hover;
            }
            _pinButton.ForeColor = TopMost ? palette.Accent : palette.TextSoft;
            _list.ApplySettings();
            foreach (var button in new[] { _collapseButton, _mainButton, _closeButton })
            {
                if (button == null) continue;
                button.BackColor = palette.Background;
                button.ForeColor = palette.Muted;
                button.FlatAppearance.MouseOverBackColor = palette.Hover;
            }
            _pinButton.BackColor = palette.Background;
            _pinButton.FlatAppearance.MouseOverBackColor = palette.Hover;
            _pinButton.ForeColor = TopMost ? Color.FromArgb(251, 191, 36) : palette.Muted;
            if (!_expanded) SetDisplay(false, false);
            Invalidate();
        }

        public void SetDisplay(bool expanded, bool persist)
        {
            if (expanded && !_expanded) SaveBounds();
            _expanded = expanded;
            _changing = true;
            try
            {
                _search.Visible = expanded;
                _viewBox.Visible = expanded;
                _filterBox.Visible = expanded;
                _list.Visible = expanded;
                _status.Visible = expanded;
                _collapseButton.Visible = expanded;
                _pinButton.Visible = expanded;
                _mainButton.Visible = expanded;
                _closeButton.Visible = expanded;
                _settingsButton.Visible = expanded;

                if (expanded)
                {
                    if (MinimumSize != new Size(320, 360)) MinimumSize = new Size(320, 360);
                    if (MaximumSize != new Size(560, 800)) MaximumSize = new Size(560, 800);
                    var bounds = ToRectangle(_state.State.Expanded);
                    if (Bounds != bounds) Bounds = bounds;
                }
                else
                {
                    var rect = _state.State.Collapsed;
                    MinimumSize = new Size(rect.Width, rect.Height);
                    MaximumSize = new Size(rect.Width, rect.Height);
                    Bounds = ToRectangle(rect);
                }
                LayoutChildren();
                if (persist)
                {
                    _state.SetDisplay(expanded ? "expanded" : "collapsed");
                    if (!expanded) SaveBounds();
                }
                Invalidate();
            }
            finally
            {
                _changing = false;
            }
        }

        public void RefreshData()
        {
            _dataDirty = false;
            var items = _index.Query(_view, _filterKind, _filterId, _search.Text, _includeHidden, _commands);
            if (_filterKind == "hidden")
            {
                items = _index.Query(_view, "all", null, _search.Text, true, _commands).Where(i => i.Hidden).ToList();
            }
            _list.SetItems(items, _state.State.Page);
            var state = _state.State;
            state.Page = _list.PageIndex;
            state.Query = _search.Text;
            state.View = _view;
            state.FilterKind = _filterKind;
            state.FilterId = _filterId;
            _stateTimer.Stop();
            _stateTimer.Start();
            var index = _index.Index;
            var updated = index.GeneratedAt;
            DateTime date;
            var label = DateTime.TryParse(updated, out date) ? date.ToLocalTime().ToString("HH:mm") : "--:--";
            _status.Text = items.Count + " 条 · 更新 " + label;
            if (!string.IsNullOrWhiteSpace(_index.LastError)) _status.Text += " · 数据可能过期";
            Invalidate();
        }

        public void RefreshIfDirty()
        {
            if (_dataDirty)
            {
                _list.InvalidateCustomIcons();
                BuildFilters();
                RefreshData();
            }
        }

        public void BuildFilters()
        {
            var previous = _filterBox.SelectedItem as FilterOption;
            _changing = true;
            try
            {
                var options = new List<FilterOption>
                {
                    new FilterOption { Kind = "all", Id = null, Label = "全部范围" },
                    new FilterOption { Kind = "hidden", Id = null, Label = "已隐藏" }
                };
                var tags = _index.Index.Items.SelectMany(i => i.Tags ?? new List<string>())
                    .Distinct(StringComparer.CurrentCultureIgnoreCase).OrderBy(t => t);
                foreach (var tag in tags) options.Add(new FilterOption { Kind = "tag", Id = tag, Label = "标签：" + tag });
                foreach (var folder in _index.Index.Folders.OrderBy(f => f.Name))
                {
                    options.Add(new FilterOption
                    {
                        Kind = "folder",
                        Id = string.Join(" / ", folder.Path ?? new List<string>()),
                        Label = "文件夹：" + (folder.Path != null && folder.Path.Count > 0 ? string.Join(" / ", folder.Path) : folder.Name)
                    });
                }
                foreach (var collection in _index.Index.Collections)
                {
                    options.Add(new FilterOption { Kind = "collection", Id = collection.Id, Label = "集合：" + collection.Name });
                }
                foreach (var folder in _index.Index.LocalFolders ?? new List<WidgetLocalFolder>())
                {
                    options.Add(new FilterOption
                    {
                        Kind = "localfolder",
                        Id = folder.Id,
                        Label = "我的文件夹：" + (folder.Path != null && folder.Path.Count > 0 ? string.Join(" / ", folder.Path) : folder.Name)
                    });
                }
                _filterBox.Items.Clear();
                foreach (var option in options) _filterBox.Items.Add(option);
                var kind = previous?.Kind ?? _filterKind;
                var id = previous != null ? previous.Id : _filterId;
                var selected = Math.Max(0, options.FindIndex(o => o.Kind == kind && o.Id == id));
                if (selected >= _filterBox.Items.Count) selected = 0;
                _filterBox.SelectedIndex = selected;
                _filterKind = options[selected].Kind;
                _filterId = options[selected].Id;
                _includeHidden = _filterKind == "hidden";
                UpdateNavigation();
            }
            finally
            {
                _changing = false;
            }
        }

        private void UpdateNavigation()
        {
            if (_viewButtons == null || _scopeButton == null) return;
            foreach (var button in _viewButtons)
                button.Selected = button.Text == (_view == "pinned" ? "置顶" : _view == "recent" ? "最近" : _view == "frequent" ? "常用" : "全部");
            var option = _filterBox.SelectedItem as FilterOption;
            _scopeButton.Text = (option == null ? "全部范围" : option.Label) + " ▾";
        }

        private void ShowScopeMenu()
        {
            if (_scopePicker != null && !_scopePicker.IsDisposed)
            {
                _scopePicker.Close();
                return;
            }
            var options = _filterBox.Items.Cast<FilterOption>().ToList();
            var picker = new ScopePickerForm(options, _filterBox.SelectedItem as FilterOption,
                () => WidgetPalette.Resolve(_settings.Widget.Theme));
            _scopePicker = picker;
            picker.TopMost = TopMost;
            picker.Picked += option =>
            {
                var index = _filterBox.Items.Cast<FilterOption>().ToList()
                    .FindIndex(candidate => candidate.Kind == option.Kind && candidate.Id == option.Id);
                if (index >= 0) _filterBox.SelectedIndex = index;
            };
            picker.FormClosed += (_, __) => { if (_scopePicker == picker) _scopePicker = null; };
            var anchor = _scopeButton.RectangleToScreen(_scopeButton.ClientRectangle);
            var area = Screen.FromRectangle(anchor).WorkingArea;
            picker.FitToArea(area);
            var x = Math.Max(area.Left, Math.Min(area.Right - picker.Width, anchor.Left));
            var y = anchor.Bottom + 4;
            if (y + picker.Height > area.Bottom) y = anchor.Top - picker.Height - 4;
            y = Math.Max(area.Top, Math.Min(area.Bottom - picker.Height, y));
            picker.Location = new Point(x, y);
            picker.Show(this);
        }

        private void LayoutChildren()
        {
            if (!_expanded) return;
            var width = ClientSize.Width;
            var height = ClientSize.Height;
            _search.SetBounds(23, 64, width - 46, 22);
            var x = 12;
            foreach (var button in _viewButtons)
            {
                button.SetBounds(x, 96, 42, 27);
                x += 44;
            }
            _scopeButton.SetBounds(x + 4, 96, Math.Max(75, width - x - 16), 27);
            _list.SetBounds(0, 131, width, Math.Max(40, height - 159));
            _status.SetBounds(14, height - 25, width - 28, 19);
            var buttonX = width - 153;
            _settingsButton.SetBounds(buttonX, 9, 26, 26);
            _pinButton.SetBounds(buttonX + 28, 9, 26, 26);
            _mainButton.SetBounds(buttonX + 56, 9, 26, 26);
            _collapseButton.SetBounds(buttonX + 84, 9, 26, 26);
            _closeButton.SetBounds(buttonX + 112, 9, 26, 26);
        }

        protected override void OnResize(EventArgs e)
        {
            base.OnResize(e);
            LayoutChildren();
            if (!_changing && !_sizing && _expanded && _stateTimer != null)
            {
                _stateTimer.Stop();
                _stateTimer.Start();
            }
        }

        protected override void OnResizeBegin(EventArgs e)
        {
            base.OnResizeBegin(e);
            _sizing = true;
            _stateTimer?.Stop();
        }

        protected override void OnResizeEnd(EventArgs e)
        {
            base.OnResizeEnd(e);
            _sizing = false;
            if (!_changing && Visible) SaveBounds();
        }

        protected override void OnVisibleChanged(EventArgs e)
        {
            base.OnVisibleChanged(e);
            if (!Visible)
            {
                _stateTimer?.Stop();
                if (_scopePicker != null && !_scopePicker.IsDisposed) _scopePicker.Close();
            }
        }

        protected override void OnMove(EventArgs e)
        {
            base.OnMove(e);
            if (!_changing && !_dragging && !_sizing && _stateTimer != null)
            {
                _stateTimer.Stop();
                _stateTimer.Start();
            }
        }

        private void SaveBounds()
        {
            if (_changing || !Visible) return;
            _state.SetBounds(Bounds, !_expanded);
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
            var palette = WidgetPalette.Resolve(_settings.Widget.Theme);
            using (var brush = new SolidBrush(palette.Background))
            using (var path = BookmarkList.RoundRect(new Rectangle(0, 0, Width - 1, Height - 1), 14))
            {
                g.FillPath(brush, path);
                using (var pen = new Pen(palette.Border, 1))
                {
                    g.DrawPath(pen, path);
                }
            }

            if (!_expanded)
            {
                DrawCollapsed(g, palette);
                return;
            }

            var dot = new Rectangle(14, 17, 8, 8);
            using (var brush = new LinearGradientBrush(dot, palette.Accent, palette.Accent2, 45f))
            {
                g.FillEllipse(brush, dot);
            }
            using (var brush = new SolidBrush(palette.Text))
            using (var format = new StringFormat { LineAlignment = StringAlignment.Center, Trimming = StringTrimming.EllipsisCharacter, FormatFlags = StringFormatFlags.NoWrap })
            {
                g.DrawString("书签小组件", _titleFont, brush, new RectangleF(28, 8, Width - 189, 28), format);
            }
            using (var shape = BookmarkList.RoundRect(new Rectangle(12, 54, Width - 24, 36), 10))
            using (var fill = new SolidBrush(palette.Background2))
            using (var border = new Pen(palette.Border))
            {
                g.FillPath(fill, shape);
                g.DrawPath(border, shape);
            }
            using (var pen = new Pen(Color.FromArgb(64, palette.Border), 1))
            {
                g.DrawLine(pen, 0, HeaderHeight, Width, HeaderHeight);
                g.DrawLine(pen, 0, Height - 28, Width, Height - 28);
            }
            using (var pen = new Pen(palette.Muted, 1))
            {
                g.DrawLine(pen, Width - 13, Height - 5, Width - 5, Height - 13);
                g.DrawLine(pen, Width - 9, Height - 5, Width - 5, Height - 9);
            }
        }

        private void DrawCollapsed(Graphics g, WidgetPalette palette)
        {
            if (_state.State.CollapsedStyle == "icon") DrawIcon(g, palette);
            else DrawCapsule(g, palette);
        }

        private void DrawCapsule(Graphics g, WidgetPalette palette)
        {
            var items = _index.Query("pinned", "all", null, "", false).Take(4).ToList();
            if (items.Count == 0) items = _index.Query("recent", "all", null, "", false).Take(4).ToList();
            using (var brush = new LinearGradientBrush(new Rectangle(14, 14, 16, 16), palette.Accent, palette.Accent2, 45f))
            {
                g.FillEllipse(brush, new Rectangle(14, 14, 16, 16));
            }
            var x = 38;
            foreach (var item in items.Take(3))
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
            var count = _index.Index.Items.Count(i => !i.Hidden);
            using (var brush = new SolidBrush(palette.Muted))
            using (var format = new StringFormat { LineAlignment = StringAlignment.Center, Trimming = StringTrimming.EllipsisCharacter, FormatFlags = StringFormatFlags.NoWrap })
            {
                g.DrawString(count + " 条", _smallFont, brush, new RectangleF(x + 2, 8, Width - x - 36, 28), format);
                g.DrawString("‹", _arrowFont, brush, new RectangleF(Width - 32, 6, 22, 30), format);
            }
        }

        private void DrawIcon(Graphics g, WidgetPalette palette)
        {
            var items = _index.Query("pinned", "all", null, "", false).Take(1).ToList();
            var item = items.FirstOrDefault();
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
            var count = _index.Index.Items.Count(i => !i.Hidden);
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
                ShowContextMenu(e.Location);
                return;
            }
            if (e.Button != MouseButtons.Left) return;
            if (!_expanded || e.Y <= HeaderHeight)
            {
                _dragging = true;
                _dragMoved = false;
                _dragStart = Cursor.Position;
                _formStart = Location;
                Capture = true;
            }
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
                SaveBounds();
            }
            else if (!_expanded)
            {
                SetDisplay(true, true);
            }
        }

        protected override void OnKeyDown(KeyEventArgs e)
        {
            base.OnKeyDown(e);
            if (e.KeyCode == Keys.Escape)
            {
                if (_expanded && _actions.CollapseWidget != null) _actions.CollapseWidget();
                else if (_actions.HideWidget != null) _actions.HideWidget();
                e.Handled = true;
            }
            else if (e.Control && e.KeyCode == Keys.F)
            {
                if (!_expanded) SetDisplay(true, true);
                _search.Focus();
                e.Handled = true;
            }
        }

        private void OnSearchKeyDown(object sender, KeyEventArgs e)
        {
            if (e.KeyCode == Keys.Escape)
            {
                if (_actions.CollapseWidget != null) _actions.CollapseWidget();
                else SetDisplay(false, true);
                e.Handled = true;
            }
            else if (e.KeyCode == Keys.Down)
            {
                _list.Focus();
                e.Handled = true;
            }
        }

        private void OnListKeyDown(object sender, KeyEventArgs e)
        {
            if (e.KeyCode == Keys.Escape)
            {
                if (_actions.CollapseWidget != null) _actions.CollapseWidget();
                else SetDisplay(false, true);
                e.Handled = true;
            }
        }

        private void OnIndexChanged()
        {
            if (IsDisposed) return;
            if (InvokeRequired)
            {
                BeginInvoke(new Action(OnIndexChanged));
                return;
            }
            if (!Visible)
            {
                _dataDirty = true;
                return;
            }
            _list.InvalidateCustomIcons();
            BuildFilters();
            RefreshData();
        }

        internal void OnOpenRequested(WidgetIndexItem item)
        {
            if (item == null || !_actions.OpenBookmark(item.Url)) return;
            _commands.Enqueue(item, "opened");
            if (_actions.CollapseWidget != null) _actions.CollapseWidget();
            else SetDisplay(false, true);
        }

        private void OnPinRequested(WidgetIndexItem item)
        {
            if (item == null) return;
            if (_commands.Enqueue(item, item.Pinned ? "unpin" : "pin") == null)
            {
                MessageBox.Show("无法保存操作，请检查磁盘空间和数据目录权限。", "书签墙");
                return;
            }
            item.Pinned = !item.Pinned;
            RefreshData();
        }

        private void OnHideRequested(WidgetIndexItem item)
        {
            if (item == null) return;
            if (_commands.Enqueue(item, item.Hidden ? "unhide" : "hide") == null)
            {
                MessageBox.Show("无法保存操作，请检查磁盘空间和数据目录权限。", "书签墙");
                return;
            }
            item.Hidden = !item.Hidden;
            RefreshData();
        }

        private void OnRowContext(WidgetIndexItem item, Point location)
        {
            var menu = new ContextMenuStrip();
            menu.Items.Add("打开", null, (_, __) => OnOpenRequested(item));
            menu.Items.Add(item.Pinned ? "取消置顶" : "置顶", null, (_, __) => OnPinRequested(item));
            menu.Items.Add(item.Hidden ? "取消隐藏" : "隐藏", null, (_, __) => OnHideRequested(item));
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("在完整书签墙中编辑", null, (_, __) =>
            {
                if (_actions.OpenMain != null) _actions.OpenMain();
            });
            ShowTrackedMenu(menu, _list, location);
        }

        private void ShowContextMenu(Point location)
        {
            var menu = new ContextMenuStrip();
            menu.Items.Add("收起为挂件", null, (_, __) =>
            {
                if (_actions.CollapseWidget != null) _actions.CollapseWidget();
                else SetDisplay(false, true);
            });
            menu.Items.Add("恢复默认窗口大小", null, (_, __) =>
            {
                var bounds = Bounds;
                bounds.Size = WidgetStateStore.DefaultExpandedSize;
                Bounds = WidgetPlacement.ResizeFrom(Bounds, bounds.Size);
                SaveBounds();
            });
            menu.Items.Add("快速搜索", null, (_, __) => { if (_actions.OpenQuick != null) _actions.OpenQuick(); });
            menu.Items.Add("打开完整书签墙", null, (_, __) => { if (_actions.OpenMain != null) _actions.OpenMain(); });
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("刷新索引", null, (_, __) => { if (_actions.RefreshIndex != null) _actions.RefreshIndex(); });
            menu.Items.Add("隐藏小组件", null, (_, __) => { if (_actions.HideWidget != null) _actions.HideWidget(); });
            menu.Items.Add("退出书签墙", null, (_, __) => { if (_actions.ExitHost != null) _actions.ExitHost(); });
            ShowTrackedMenu(menu, this, location);
        }

        private void ShowTrackedMenu(ContextMenuStrip menu, Control owner, Point location)
        {
            _activeMenu = menu;
            menu.Closed += (_, __) =>
            {
                if (_activeMenu == menu) _activeMenu = null;
                menu.Dispose();
            };
            menu.Show(owner, location);
        }

        private Button MakeHeaderButton(string text, string tooltip, EventHandler onClick)
        {
            var palette = WidgetPalette.Resolve(_settings.Widget.Theme);
            var button = new WidgetButton(() => WidgetPalette.Resolve(_settings.Widget.Theme))
            {
                Quiet = true,
                Text = text,
                FlatStyle = FlatStyle.Flat,
                BackColor = palette.Background,
                ForeColor = palette.Muted,
                Font = new Font("Segoe UI Symbol", 10f),
                TabStop = false,
                TextAlign = ContentAlignment.MiddleCenter
            };
            button.FlatAppearance.BorderSize = 0;
            button.FlatAppearance.MouseOverBackColor = palette.Hover;
            button.AccessibleName = tooltip;
            button.Click += onClick;
            return button;
        }

        private static Rectangle ToRectangle(RectState rect)
        {
            return new Rectangle(rect.X, rect.Y, rect.Width, rect.Height);
        }

        protected override void WndProc(ref Message m)
        {
            if (m.Msg == NativeMethods.WM_NCHITTEST && _expanded)
            {
                var screen = new Point((short)(m.LParam.ToInt32() & 0xFFFF), (short)((m.LParam.ToInt32() >> 16) & 0xFFFF));
                var client = PointToClient(screen);
                const int grip = 6;
                if (client.X >= ClientSize.Width - 16 && client.Y >= ClientSize.Height - 16)
                {
                    m.Result = new IntPtr(NativeMethods.HTBOTTOMRIGHT);
                    return;
                }
                var left = client.X <= grip;
                var right = client.X >= ClientSize.Width - grip;
                var top = client.Y <= grip;
                var bottom = client.Y >= ClientSize.Height - grip;
                if (left && top) { m.Result = new IntPtr(NativeMethods.HTTOPLEFT); return; }
                if (right && top) { m.Result = new IntPtr(NativeMethods.HTTOPRIGHT); return; }
                if (left && bottom) { m.Result = new IntPtr(NativeMethods.HTBOTTOMLEFT); return; }
                if (right && bottom) { m.Result = new IntPtr(NativeMethods.HTBOTTOMRIGHT); return; }
                if (left) { m.Result = new IntPtr(NativeMethods.HTLEFT); return; }
                if (right) { m.Result = new IntPtr(NativeMethods.HTRIGHT); return; }
                if (top) { m.Result = new IntPtr(NativeMethods.HTTOP); return; }
                if (bottom) { m.Result = new IntPtr(NativeMethods.HTBOTTOM); return; }
            }
            base.WndProc(ref m);
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                _index.Changed -= OnIndexChanged;
                if (_scopePicker != null && !_scopePicker.IsDisposed) _scopePicker.Close();
                _searchTimer.Dispose();
                _stateTimer.Dispose();
                _viewBox.Dispose();
                _filterBox.Dispose();
                _titleFont.Dispose();
                _smallFont.Dispose();
                _arrowFont.Dispose();
            }
            base.Dispose(disposing);
        }
    }

    internal sealed class ViewOption
    {
        public string Id { get; }
        public string Label { get; }
        public ViewOption(string id, string label)
        {
            Id = id;
            Label = label;
        }
        public override string ToString() { return Label; }
    }
}
