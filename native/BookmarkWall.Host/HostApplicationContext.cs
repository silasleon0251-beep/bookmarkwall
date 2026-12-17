using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Windows.Forms;
using Microsoft.Win32;
using Newtonsoft.Json.Linq;

namespace BookmarkWall.Host
{
    internal sealed class HostApplicationContext : ApplicationContext
    {
        private const int HotkeyMain = 1;
        private const int HotkeyQuick = 2;
        private const int HotkeyWidget = 3;

        private readonly string[] _args;
        private readonly HostPaths _paths;
        private readonly Control _dispatcher;
        private readonly SingleInstance _single;
        private readonly HostSettings _settings;
        private readonly WidgetStateStore _state;
        private readonly IndexStore _index;
        private readonly CommandQueue _commands;
        private readonly FaviconCache _favicons;
        private readonly HostIpc _ipc;
        private readonly HostActions _actions;
        private HotkeyManager _hotkeys;
        private readonly JObject _hotkeyStatus = new JObject();
        private readonly System.Windows.Forms.Timer _retry = new System.Windows.Forms.Timer { Interval = 10000 };
        private NotifyIcon _tray;
        private ContextMenuStrip _trayMenu;
        private WidgetForm _widget;
        private CapsuleForm _capsule;
        private readonly System.Windows.Forms.Timer _hoverTimer = new System.Windows.Forms.Timer { Interval = 100 };
        private DateTime? _hoverSince;
        private DateTime? _outsideSince;
        private Rectangle? _suppressUntilLeave;
        private QuickPanelForm _quick;
        private Process _mainProcess;
        private System.Windows.Forms.Timer _indexTimer;
        private System.Windows.Forms.Timer _settingsTimer;
        private System.Windows.Forms.Timer _indexReloadTimer;
        private FileSystemWatcher _settingsWatcher;
        private FileSystemWatcher _indexWatcher;
        private bool _exiting;
        private bool _reloadingSettings;
        private DateTime _lastMainLaunch;
        private int _mainLaunchAttempts;
        private bool _mainLaunchConfirmed;
        private bool _mainClosedByUser;
        private System.Windows.Forms.Timer _openRetry;

        public HostApplicationContext(string[] args)
        {
            _args = args ?? new string[0];
            _dispatcher = new Control();
            _dispatcher.CreateControl();
            _paths = new HostPaths();
            HostLog.Init(_paths);
            HostLog.Info("host starting");
            Application.ThreadException += (_, e) => HostLog.Error("ui thread exception", e.Exception);
            AppDomain.CurrentDomain.UnhandledException += (_, e) => HostLog.Error("unhandled exception", e.ExceptionObject as Exception);
            _single = new SingleInstance();
            if (!_single.IsFirst)
            {
                _single.RequestOpen();
                ExitThread();
                Environment.Exit(0);
                return;
            }

            _hoverTimer.Tick += (_, __) => UpdateWidgetHover();
            _settings = HostSettings.Load(_paths.SettingsFile);
            SystemEvents.UserPreferenceChanged += OnUserPreferenceChanged;
            _state = new WidgetStateStore(_paths);
            if (!_state.HasState)
            {
                _state.State.Display = _settings.Widget.Display == "collapsed" ? "collapsed" : "expanded";
            }
            if (_state.State.CollapsedStyle != _settings.Widget.CollapsedStyle)
                _state.SetStyle(_settings.Widget.CollapsedStyle);
            _commands = new CommandQueue(_paths);
            _favicons = new FaviconCache(_paths.FaviconDir);
            _index = new IndexStore(_paths, _settings);
            _index.Changed += OnIndexChanged;
            _commands.CommandAdded += OnCommandAdded;
            _ipc = new HostIpc();
            _ipc.Message += OnPipeMessage;
            _ipc.Start();
            _retry.Tick += (_, __) =>
            {
                if (_ipc.IsConnected)
                    foreach (var pending in _commands.Commands) SendCommand(pending);
            };
            _retry.Start();

            _actions = new HostActions
            {
                OpenMain = () => OpenMain(),
                OpenQuick = OpenQuick,
                ExpandWidget = ExpandWidget,
                CollapseWidget = CollapseWidget,
                HideWidget = () => HideWidget(true),
                ExitHost = ExitHost,
                OpenSettings = OpenSettings,
                RefreshIndex = RefreshIndex,
                SetAlwaysOnTop = SetAlwaysOnTop
            };

            if (_settings.System.StartAtLogin) StartupRegistration.Apply(true);
            CreateTray();
            ApplyHotkeys();
            _index.Load();
            _indexTimer = new System.Windows.Forms.Timer { Interval = 5 * 60 * 1000 };
            _indexTimer.Tick += (_, __) =>
            {
                _indexTimer.Stop();
                if (!_ipc.IsConnected) _index.RefreshIfSourcesChanged();
                _indexTimer.Start();
            };
            _indexTimer.Start();
            WatchSettings();
            WatchIndex();

            // Hover mode always starts as a compact widget. Display is transient.
            _state.State.Display = "collapsed";
            if (_settings.Widget.Enabled || _args.Contains("--toggle-widget") || _args.Contains("--widget"))
            {
                ShowWidget();
            }
            if (_args.Contains("--open-quick") || _args.Contains("--quick"))
            {
                OpenQuick();
            }
            else if (_args.Contains("--open-main") || (!_args.Contains("--startup") && !_args.Contains("--toggle-widget")))
            {
                OpenMain();
            }
            _single.ListenForOpen(() => Post(() => OpenMain()));
            HostLog.Info("host ready");
        }

        private void CreateTray()
        {
            Icon icon = null;
            try
            {
                icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            }
            catch
            {
                /* ignore */
            }
            if (icon == null)
            {
                try
                {
                    var path = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "icon.ico");
                    if (File.Exists(path)) icon = new Icon(path);
                }
                catch
                {
                    /* ignore */
                }
            }
            if (icon == null) icon = SystemIcons.Application;
            _tray = new NotifyIcon { Icon = icon, Text = "书签墙", Visible = true };
            _tray.DoubleClick += (_, __) => OpenMain();
            RebuildTrayMenu();
        }

        private void RebuildTrayMenu()
        {
            if (_tray == null) return;
            var menu = new ContextMenuStrip();
            menu.Items.Add("打开书签墙", null, (_, __) => OpenMain());
            menu.Items.Add("快速搜索…", null, (_, __) => OpenQuick());
            var widget = new ToolStripMenuItem("桌面小组件")
            {
                Checked = (_widget != null && !_widget.IsDisposed && _widget.Visible) ||
                          (_capsule != null && !_capsule.IsDisposed && _capsule.Visible)
            };
            widget.Click += (_, __) => ToggleWidget();
            menu.Items.Add(widget);
            var top = new ToolStripMenuItem("窗口置顶") { Checked = _settings.Widget.AlwaysOnTop };
            top.Click += (_, __) => SetAlwaysOnTop(!_settings.Widget.AlwaysOnTop);
            menu.Items.Add(top);
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("刷新索引", null, (_, __) => RefreshIndex());
            menu.Items.Add("设置…", null, (_, __) => OpenSettings());
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("退出", null, (_, __) => ExitHost());
            if (_trayMenu != null) _trayMenu.Dispose();
            _trayMenu = menu;
            _tray.ContextMenuStrip = menu;
        }

        private void ApplyHotkeys()
        {
            if (_hotkeys != null)
            {
                _hotkeys.Dispose();
                _hotkeys = null;
            }
            _hotkeys = new HotkeyManager();
            RegisterHotkey(HotkeyMain, _settings.System.Hotkey, ToggleMain);
            RegisterHotkey(HotkeyQuick, _settings.System.QuickHotkey, OpenQuick);
            RegisterHotkey(HotkeyWidget, _settings.System.WidgetHotkey, ToggleWidget);
        }

        private void RegisterHotkey(int id, string accelerator, Action action)
        {
            string message;
            var registered = _hotkeys.Register(id, accelerator, action, out message);
            var name = id == HotkeyMain ? "main" : id == HotkeyQuick ? "quick" : "widget";
            _hotkeyStatus[name] = new JObject
            {
                ["hotkey"] = accelerator ?? "",
                ["registered"] = registered,
                ["message"] = message ?? ""
            };
            if (!registered)
            {
                HostLog.Warn("hotkey not registered " + accelerator + ": " + message);
            }
            else
            {
                HostLog.Info("hotkey registered " + accelerator);
            }
        }

        private void ToggleMain()
        {
            if (_ipc.IsConnected) _ipc.Send(new JObject { ["type"] = "toggle-main" });
            else OpenMain();
        }

        private void OpenMain(string extraArguments = null)
        {
            if (_exiting) return;
            var type = extraArguments == "--open-settings" ? "open-settings" : "open-main";
            if (_ipc.IsConnected && _ipc.Send(new JObject { ["type"] = type })) return;
            if (_mainProcess != null)
            {
                try
                {
                    if (!_mainProcess.HasExited)
                    {
                        ScheduleOpen(extraArguments);
                        return;
                    }
                }
                catch
                {
                    /* gone */
                }
            }
            var exe = _paths.FindElectronExecutable();
            if (string.IsNullOrWhiteSpace(exe))
            {
                HostLog.Warn("Electron executable not found");
                MessageBox.Show("找不到书签墙主程序。请重新安装，或设置 BOOKMARKWALL_ELECTRON_EXE。",
                    "书签墙", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }
            try
            {
                var electronApp = _paths.ElectronAppPath;
                var arguments = string.IsNullOrWhiteSpace(electronApp)
                    ? "--host-managed"
                    : "\"" + electronApp + "\" --host-managed";
                if (!string.IsNullOrWhiteSpace(extraArguments)) arguments += " " + extraArguments;
                HostLog.Info("launch electron " + exe + " " + arguments);
                var startInfo = new ProcessStartInfo
                {
                    FileName = exe,
                    Arguments = arguments,
                    WorkingDirectory = Path.GetDirectoryName(exe),
                    UseShellExecute = false
                };
                try
                {
                    startInfo.EnvironmentVariables.Remove("ELECTRON_RUN_AS_NODE");
                }
                catch
                {
                    /* environment collection may be unavailable */
                }
                _lastMainLaunch = DateTime.UtcNow;
                _mainLaunchAttempts++;
                _mainLaunchConfirmed = false;
                _mainClosedByUser = false;
                _mainProcess = Process.Start(startInfo);
                if (_mainProcess != null)
                {
                    var launched = _mainProcess;
                    launched.EnableRaisingEvents = true;
                    launched.Exited += (_, __) => Post(() =>
                    {
                        if (_mainProcess != launched) return;
                        _mainProcess = null;
                        launched.Dispose();
                        RebuildTrayMenu();
                        if (!_exiting && !_mainLaunchConfirmed && !_mainClosedByUser &&
                            !_ipc.IsConnected && DateTime.UtcNow - _lastMainLaunch < TimeSpan.FromSeconds(3) &&
                            _mainLaunchAttempts < 4)
                            ScheduleOpen(extraArguments);
                    });
                }
            }
            catch (Exception ex)
            {
                HostLog.Error("launch electron failed", ex);
                MessageBox.Show("启动书签墙失败：" + ex.Message, "书签墙", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }

        private void ScheduleOpen(string extraArguments)
        {
            if (_openRetry != null || _exiting) return;
            _openRetry = new System.Windows.Forms.Timer { Interval = 350 };
            _openRetry.Tick += (_, __) =>
            {
                _openRetry.Dispose();
                _openRetry = null;
                OpenMain(extraArguments);
            };
            _openRetry.Start();
        }

        private void OpenSettings()
        {
            if (_ipc.IsConnected)
            {
                _ipc.Send(new JObject { ["type"] = "open-settings" });
                return;
            }
            OpenMain("--open-settings");
        }

        private void OpenQuick()
        {
            if (_exiting) return;
            if (_quick != null && !_quick.IsDisposed)
            {
                _quick.Activate();
                return;
            }
            _quick = new QuickPanelForm(_index, _commands, _favicons);
            _quick.FormClosed += (_, __) => _quick = null;
            _quick.Show();
            _quick.Activate();
        }

        private void ShowWidget()
        {
            if (_exiting) return;
            _state.State.Display = "collapsed";
            CreateCapsule();
            _hoverTimer.Start();
            if (!_settings.Widget.Enabled)
            {
                HostSettingsFile.UpdateWidget(_paths.SettingsFile, widget => widget["enabled"] = true);
                _settings.Widget.Enabled = true;
                NotifyWidgetSettingsUpdated();
            }
            RebuildTrayMenu();
        }

        private void CreateExpandedWidget()
        {
            if (_capsule != null && !_capsule.IsDisposed) _capsule.Hide();
            if (_widget != null && !_widget.IsDisposed)
            {
                if (!_widget.Visible)
                {
                    _widget.SetDisplay(true, false);
                    _widget.RefreshIfDirty();
                    _widget.Show();
                }
                return;
            }
            _widget = new WidgetForm(_index, _commands, _settings, _state, _favicons, _actions);
            _widget.FormClosed += (_, __) =>
            {
                _widget = null;
                RebuildTrayMenu();
            };
            _widget.Show();
        }

        private void CreateCapsule()
        {
            if (_widget != null && !_widget.IsDisposed) _widget.Hide();
            if (_capsule != null && !_capsule.IsDisposed)
            {
                _capsule.ApplySettings();
                if (!_capsule.Visible) _capsule.Show();
                return;
            }
            _capsule = new CapsuleForm(_index, _state, _settings, _favicons, _actions);
            _capsule.FormClosed += (_, __) =>
            {
                _capsule = null;
                RebuildTrayMenu();
            };
            _capsule.Show();
        }

        private void OnUserPreferenceChanged(object sender, UserPreferenceChangedEventArgs e)
        {
            WidgetPalette.InvalidateSystemTheme();
            Post(() =>
            {
                if (_exiting || _settings.Widget.Theme != "system") return;
                if (_widget != null && !_widget.IsDisposed) _widget.ApplySettings();
                if (_capsule != null && !_capsule.IsDisposed) _capsule.ApplySettings();
            });
        }

        private void UpdateWidgetHover()
        {
            if (_exiting) return;
            var cursor = Cursor.Position;
            var now = DateTime.UtcNow;
            if (_suppressUntilLeave.HasValue)
            {
                if (_suppressUntilLeave.Value.Contains(cursor) ||
                    (_capsule != null && !_capsule.IsDisposed && _capsule.Bounds.Contains(cursor)))
                {
                    _hoverSince = null;
                    return;
                }
                _suppressUntilLeave = null;
            }

            if (_capsule != null && !_capsule.IsDisposed && _capsule.Visible)
            {
                _outsideSince = null;
                if (_capsule.IsInteracting || !_capsule.Bounds.Contains(cursor))
                {
                    _hoverSince = null;
                    return;
                }
                if (!_hoverSince.HasValue) _hoverSince = now;
                if (now - _hoverSince.Value >= TimeSpan.FromMilliseconds(200)) ExpandWidget();
            }
            else if (_widget != null && !_widget.IsDisposed && _widget.Visible)
            {
                _hoverSince = null;
                if (_widget.IsInteracting || _widget.Bounds.Contains(cursor))
                {
                    _outsideSince = null;
                    return;
                }
                if (!_outsideSince.HasValue) _outsideSince = now;
                if (now - _outsideSince.Value >= TimeSpan.FromMilliseconds(350)) CollapseWidget();
            }
            else
            {
                _hoverSince = null;
                _outsideSince = null;
            }
        }

        private void CollapseWidget()
        {
            if (_exiting) return;
            if (_widget != null && !_widget.IsDisposed && _widget.Visible)
            {
                var bounds = _widget.Bounds;
                _state.SetBounds(bounds, false, false);
                // Prevent reopening under the pointer after a link or the collapse button is clicked.
                _suppressUntilLeave = bounds;
                var compact = _state.State.Collapsed;
                _state.SetBounds(WidgetPlacement.ResizeFrom(bounds, new Size(compact.Width, compact.Height)), true, false);
            }
            _hoverSince = null;
            _outsideSince = null;
            _state.SetDisplay("collapsed", false);
            CreateCapsule();
        }

        private void ExpandWidget()
        {
            if (_exiting) return;
            _suppressUntilLeave = null;
            if (_capsule != null && !_capsule.IsDisposed)
            {
                var expanded = _state.State.Expanded;
                _state.SetBounds(WidgetPlacement.ResizeFrom(_capsule.Bounds, new Size(expanded.Width, expanded.Height)), false, false);
            }
            _hoverSince = null;
            _outsideSince = null;
            _state.SetDisplay("expanded", false);
            CreateExpandedWidget();
        }

        private void HideWidget(bool persist = true)
        {
            _hoverTimer.Stop();
            _hoverSince = null;
            _outsideSince = null;
            _suppressUntilLeave = null;
            if (_widget != null && !_widget.IsDisposed)
            {
                _widget.PersistBounds();
                _widget.Hide();
                _widget.Dispose();
                _widget = null;
            }
            if (_capsule != null && !_capsule.IsDisposed)
            {
                _capsule.Hide();
                _capsule.Dispose();
                _capsule = null;
            }
            if (persist && _settings.Widget.Enabled)
            {
                HostSettingsFile.UpdateWidget(_paths.SettingsFile, widget => widget["enabled"] = false);
                _settings.Widget.Enabled = false;
                NotifyWidgetSettingsUpdated();
            }
            RebuildTrayMenu();
        }

        private void ToggleWidget()
        {
            if ((_widget != null && !_widget.IsDisposed && _widget.Visible) ||
                (_capsule != null && !_capsule.IsDisposed && _capsule.Visible)) HideWidget();
            else ShowWidget();
        }

        private void SetAlwaysOnTop(bool value)
        {
            var changed = _settings.Widget.AlwaysOnTop != value;
            _settings.Widget.AlwaysOnTop = value;
            if (changed)
            {
                HostSettingsFile.UpdateWidget(_paths.SettingsFile, widget => widget["alwaysOnTop"] = value);
                NotifyWidgetSettingsUpdated();
            }
            if (_widget != null && !_widget.IsDisposed) _widget.ApplySettings();
            if (_capsule != null && !_capsule.IsDisposed) _capsule.ApplySettings();
            RebuildTrayMenu();
        }

        private void NotifyWidgetSettingsUpdated()
        {
            if (_ipc.IsConnected) _ipc.Send(new JObject { ["type"] = "widget-settings-updated" });
        }

        private void RefreshIndex()
        {
            if (_ipc.IsConnected)
            {
                _ipc.Send(new JObject { ["type"] = "refresh-index" });
                return;
            }
            _index.RefreshIfSourcesChanged();
            // Forms subscribe to index changes and refresh themselves when visible.
        }

        private void OnIndexChanged()
        {
            if (_exiting) return;
            // Forms subscribe to index changes and refresh themselves when visible.
            if (_quick != null && !_quick.IsDisposed) _quick.RefreshResults();
        }

        private void OnCommandAdded(WidgetCommand command)
        {
            if (command == null || !_ipc.IsConnected) return;
            SendCommand(command);
        }

        private void SendCommand(WidgetCommand command)
        {
            if (command == null) return;
            _ipc.Send(new JObject
            {
                ["type"] = "command",
                ["command"] = JObject.FromObject(command)
            });
        }

        private void Post(Action action)
        {
            if (action == null) return;
            try
            {
                if (_dispatcher.IsDisposed) return;
                if (_dispatcher.InvokeRequired) _dispatcher.BeginInvoke(action);
                else action();
            }
            catch (Exception ex)
            {
                HostLog.Warn("dispatcher post failed: " + ex.Message);
            }
        }

        private void OnPipeMessage(JObject message)
        {
            if (message == null) return;
            Post(() => HandlePipeMessage(message));
        }

        private void HandlePipeMessage(JObject message)
        {
            var type = (string)message["type"];
            if (type == "main-opened" || type == "index-updated")
            {
                if (type == "main-opened")
                {
                    HostLog.Info("main app connected");
                    _mainLaunchAttempts = 0;
                    _mainLaunchConfirmed = true;
                }
                if (type == "index-updated") QueueIndexReload();
                else _index.ReloadFromElectron();
                foreach (var pending in _commands.Commands) SendCommand(pending);
                RebuildTrayMenu();
            }
            else if (type == "main-closed")
            {
                _mainLaunchAttempts = 0;
                _mainClosedByUser = true;
                RebuildTrayMenu();
            }
            else if (type == "ack-commands")
            {
                var ids = (message["ids"] as JArray)?.Select(item => (string)item)
                    .Where(item => !string.IsNullOrWhiteSpace(item)).ToList();
                if (ids != null && _commands.Acknowledge(ids))
                    _ipc.Send(new JObject { ["type"] = "commands-removed", ["ids"] = new JArray(ids) });
                _index.ReloadFromElectron();
            }
            else if (type == "settings-changed")
            {
                _settingsTimer?.Stop();
                ReloadSettings();
                _ipc.Send(new JObject
                {
                    ["type"] = "hotkey-status", ["requestId"] = message["requestId"],
                    ["hotkeys"] = _hotkeyStatus.DeepClone()
                });
            }
            else if (type == "open-main")
            {
                OpenMain();
            }
            else if (type == "toggle-widget")
            {
                ToggleWidget();
            }
            else if (type == "open-quick")
            {
                OpenQuick();
            }
            else if (type == "quit")
            {
                ExitHost();
            }
        }

        private void WatchSettings()
        {
            try
            {
                _settingsWatcher = new FileSystemWatcher(_paths.UserData, "settings.json")
                {
                    NotifyFilter = NotifyFilters.LastWrite | NotifyFilters.Size | NotifyFilters.FileName
                };
                _settingsWatcher.Renamed += (_, __) => Post(QueueSettingsReload);
                _settingsWatcher.Changed += (_, __) => Post(QueueSettingsReload);
                _settingsWatcher.Created += (_, __) => Post(QueueSettingsReload);
                _settingsWatcher.EnableRaisingEvents = true;
            }
            catch (Exception ex)
            {
                HostLog.Warn("settings watcher failed: " + ex.Message);
            }
            _settingsTimer = new System.Windows.Forms.Timer { Interval = 500 };
            _settingsTimer.Tick += (_, __) =>
            {
                _settingsTimer.Stop();
                ReloadSettings();
            };
        }

        private void QueueSettingsReload()
        {
            if (_reloadingSettings || _settingsTimer == null) return;
            try
            {
                _settingsTimer.Stop();
                _settingsTimer.Start();
            }
            catch
            {
                /* ignore */
            }
        }

        private void ReloadSettings()
        {
            if (_reloadingSettings) return;
            _reloadingSettings = true;
            try
            {
                var next = HostSettings.Load(_paths.SettingsFile);
                _settings.Widget.IconSize = next.Widget.IconSize;
                _settings.Widget.Theme = next.Widget.Theme;
                _settings.Widget.Display = next.Widget.Display;
                _settings.Widget.Enabled = next.Widget.Enabled;
                _settings.Widget.AlwaysOnTop = next.Widget.AlwaysOnTop;
                _settings.Widget.Opacity = next.Widget.Opacity;
                _settings.Widget.DefaultView = next.Widget.DefaultView;
                _settings.Widget.CollapsedStyle = next.Widget.CollapsedStyle;
                _settings.System.Hotkey = next.System.Hotkey;
                _settings.System.QuickHotkey = next.System.QuickHotkey;
                _settings.System.WidgetHotkey = next.System.WidgetHotkey;
                var loginChanged = _settings.System.StartAtLogin != next.System.StartAtLogin;
                _settings.System.StartAtLogin = next.System.StartAtLogin;
                if (next.Widget.Enabled && !((_widget != null && _widget.Visible) || (_capsule != null && _capsule.Visible))) ShowWidget();
                else if (!next.Widget.Enabled && (_widget != null || _capsule != null)) HideWidget();
                if (_widget != null && !_widget.IsDisposed)
                {
                    _widget.ApplySettings();
                }
                if (_capsule != null && !_capsule.IsDisposed) _capsule.ApplySettings();
                ApplyHotkeys();
                if (loginChanged) StartupRegistration.Apply(_settings.System.StartAtLogin);
                RebuildTrayMenu();
            }
            finally
            {
                _reloadingSettings = false;
            }
        }

        private void WatchIndex()
        {
            try
            {
                _indexReloadTimer = new System.Windows.Forms.Timer { Interval = 200 };
                _indexReloadTimer.Tick += (_, __) =>
                {
                    _indexReloadTimer.Stop();
                    if (!_exiting) _index.ReloadFromElectron();
                };
                _indexWatcher = new FileSystemWatcher(_paths.UserData, "widget-index.json")
                {
                    NotifyFilter = NotifyFilters.LastWrite | NotifyFilters.Size
                };
                _indexWatcher.NotifyFilter |= NotifyFilters.FileName;
                _indexWatcher.Renamed += (_, __) => Post(QueueIndexReload);
                _indexWatcher.Changed += (_, __) => Post(QueueIndexReload);
                _indexWatcher.Created += (_, __) => Post(QueueIndexReload);
                _indexWatcher.EnableRaisingEvents = true;
            }
            catch (Exception ex)
            {
                HostLog.Warn("index watcher failed: " + ex.Message);
            }
        }

        private void QueueIndexReload()
        {
            if (_exiting || _indexReloadTimer == null) return;
            _indexReloadTimer.Stop();
            _indexReloadTimer.Start();
        }

        private void ExitHost()
        {
            if (_exiting) return;
            _exiting = true;
            try
            {
                if (_ipc.IsConnected) _ipc.Send(new JObject { ["type"] = "quit-main" });
                HideWidget(false);
                if (_quick != null && !_quick.IsDisposed) _quick.ClosePanel();
                if (_tray != null) _tray.Visible = false;
                if (_hotkeys != null) _hotkeys.Dispose();
                _openRetry?.Dispose();
                SystemEvents.UserPreferenceChanged -= OnUserPreferenceChanged;
                _hoverTimer.Dispose();
                _indexReloadTimer?.Dispose();
                _indexTimer?.Dispose();
                _settingsTimer?.Dispose();
                _retry.Dispose();
                _ipc.Dispose();
                if (_settingsWatcher != null) _settingsWatcher.Dispose();
                if (_indexWatcher != null) _indexWatcher.Dispose();
                if (_trayMenu != null) _trayMenu.Dispose();
                if (_tray != null) _tray.Dispose();
                if (_favicons != null) _favicons.Dispose();
                _dispatcher.Dispose();
                _single.Dispose();
            }
            catch (Exception ex)
            {
                HostLog.Warn("exit cleanup: " + ex.Message);
            }
            ExitThread();
        }
    }
}
