using System;
using System.Drawing;
using System.Linq;
using System.Windows.Forms;

namespace BookmarkWall.Host
{
    internal sealed class WidgetStateStore
    {
        private readonly HostPaths _paths;
        public WidgetState State { get; private set; }
        public bool HasState { get; private set; }

        public WidgetStateStore(HostPaths paths)
        {
            _paths = paths;
            var stored = JsonFile.Read<WidgetState>(paths.WidgetStateFile);
            HasState = stored != null;
            State = stored ?? new WidgetState();
            State.Expanded = State.Expanded ?? DefaultExpanded();
            State.Collapsed = State.Collapsed ?? DefaultCollapsed(State.CollapsedStyle);
            if (State.Display != "collapsed") State.Display = "expanded";
            if (State.CollapsedStyle != "icon") State.CollapsedStyle = "capsule";
            ClampAll();
        }

        public RectState CurrentRect
        {
            get { return State.Display == "collapsed" ? State.Collapsed : State.Expanded; }
        }

        public void SetDisplay(string display, bool persist = true)
        {
            State.Display = display == "collapsed" ? "collapsed" : "expanded";
            if (persist) Save();
        }

        public void SetStyle(string style)
        {
            State.CollapsedStyle = style == "icon" ? "icon" : "capsule";
            var next = DefaultCollapsed(State.CollapsedStyle);
            next.X = State.Collapsed.X;
            next.Y = State.Collapsed.Y;
            State.Collapsed = next;
            ClampAll();
            Save();
        }

        public void SetBounds(Rectangle bounds, bool collapsed, bool persist = true)
        {
            var rect = new RectState { X = bounds.X, Y = bounds.Y, Width = bounds.Width, Height = bounds.Height };
            if (collapsed) State.Collapsed = rect;
            else State.Expanded = rect;
            ClampAll();
            if (persist) Save();
        }

        public void Save()
        {
            try
            {
                JsonFile.Write(_paths.WidgetStateFile, State);
            }
            catch (Exception ex)
            {
                HostLog.Warn("widget state save failed: " + ex.Message);
            }
        }

        private void ClampAll()
        {
            State.Expanded = Clamp(State.Expanded, 320, 360, 560, 800);
            State.Collapsed = Clamp(State.Collapsed, State.CollapsedStyle == "icon" ? 56 : 180, State.CollapsedStyle == "icon" ? 56 : 40,
                State.CollapsedStyle == "icon" ? 56 : 300, State.CollapsedStyle == "icon" ? 56 : 64);
        }

        private static RectState Clamp(RectState rect, int minWidth, int minHeight, int maxWidth, int maxHeight)
        {
            rect.Width = Math.Max(minWidth, Math.Min(maxWidth, rect.Width));
            rect.Height = Math.Max(minHeight, Math.Min(maxHeight, rect.Height));
            var bounds = new Rectangle(rect.X, rect.Y, rect.Width, rect.Height);
            var screen = Screen.AllScreens.FirstOrDefault(s => s.WorkingArea.IntersectsWith(bounds))
                ?? Screen.PrimaryScreen;
            var area = screen.WorkingArea;
            if (!area.IntersectsWith(bounds) || rect.X < area.Left - 40 || rect.Y < area.Top - 40)
            {
                rect.X = area.Right - rect.Width - 24;
                rect.Y = area.Bottom - rect.Height - 24;
            }
            rect.X = Math.Max(area.Left, Math.Min(area.Right - rect.Width, rect.X));
            rect.Y = Math.Max(area.Top, Math.Min(area.Bottom - rect.Height, rect.Y));
            return rect;
        }

        internal static readonly Size DefaultExpandedSize = new Size(400, 420);

        private static RectState DefaultExpanded()
        {
            var area = Screen.PrimaryScreen.WorkingArea;
            return new RectState { Width = DefaultExpandedSize.Width, Height = DefaultExpandedSize.Height, X = area.Right - DefaultExpandedSize.Width - 24, Y = area.Bottom - DefaultExpandedSize.Height - 24 };
        }

        private static RectState DefaultCollapsed(string style)
        {
            var area = Screen.PrimaryScreen.WorkingArea;
            var width = style == "icon" ? 56 : 216;
            var height = style == "icon" ? 56 : 44;
            return new RectState { Width = width, Height = height, X = area.Right - width - 24, Y = area.Bottom - height - 24 };
        }
    }
}
