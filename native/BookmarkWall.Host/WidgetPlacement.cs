using System;
using System.Collections.Generic;
using System.Drawing;
using System.Linq;
using System.Runtime.InteropServices;
using System.Windows.Forms;

namespace BookmarkWall.Host
{
    // Coordinates are in screen pixels, including negative coordinates on secondary monitors.
    internal static class WidgetPlacement
    {
        internal const int SnapDistance = 16;

        [StructLayout(LayoutKind.Sequential)]
        private struct NativeRect { public int Left, Top, Right, Bottom; }
        private delegate bool EnumWindowsProc(IntPtr hwnd, IntPtr lParam);
        [DllImport("user32.dll")] private static extern bool EnumWindows(EnumWindowsProc callback, IntPtr lParam);
        [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr hwnd);
        [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr hwnd);
        [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint processId);
        [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr hwnd, out NativeRect rect);
        [DllImport("dwmapi.dll")] private static extern int DwmGetWindowAttribute(IntPtr hwnd, int attr, out NativeRect rect, int size);
        [DllImport("dwmapi.dll", EntryPoint = "DwmGetWindowAttribute")] private static extern int GetCloaked(IntPtr hwnd, int attr, out int value, int size);

        private static List<Rectangle> _windowSnapshot = new List<Rectangle>();
        private static DateTime _windowSnapshotTime;

        private static IEnumerable<Rectangle> Windows(bool refresh)
        {
            var now = DateTime.UtcNow;
            if (!refresh && now - _windowSnapshotTime < TimeSpan.FromMilliseconds(800)) return _windowSnapshot;
            var windows = new List<Rectangle>();
            uint ownPid;
            using (var process = System.Diagnostics.Process.GetCurrentProcess()) ownPid = (uint)process.Id;
            EnumWindows((hwnd, unused) =>
            {
                uint pid;
                GetWindowThreadProcessId(hwnd, out pid);
                if (pid == ownPid || !IsWindowVisible(hwnd) || IsIconic(hwnd)) return true;
                int cloaked;
                NativeRect rect;
                try
                {
                    if (GetCloaked(hwnd, 14, out cloaked, sizeof(int)) == 0 && cloaked != 0) return true;
                    if (DwmGetWindowAttribute(hwnd, 9, out rect, Marshal.SizeOf(typeof(NativeRect))) != 0 &&
                        !GetWindowRect(hwnd, out rect)) return true;
                }
                catch (DllNotFoundException) { if (!GetWindowRect(hwnd, out rect)) return true; }
                catch (EntryPointNotFoundException) { if (!GetWindowRect(hwnd, out rect)) return true; }
                var bounds = Rectangle.FromLTRB(rect.Left, rect.Top, rect.Right, rect.Bottom);
                if (bounds.Width >= 80 && bounds.Height >= 60) windows.Add(bounds);
                return true;
            }, IntPtr.Zero);
            _windowSnapshot = windows;
            _windowSnapshotTime = now;
            return windows;
        }

        // Compare both sides with the work area and nearby window edges.
        internal static Rectangle Snap(Rectangle bounds)
        {
            return Align(bounds, bounds.Size, true);
        }

        internal static Rectangle ResizeFrom(Rectangle bounds, Size size)
        {
            return Align(bounds, size, false);
        }

        private static Rectangle Align(Rectangle old, Size size, bool dragging)
        {
            var area = Screen.FromRectangle(old).WorkingArea;
            var xs = new List<int> { area.Left, area.Right };
            var ys = new List<int> { area.Top, area.Bottom };
            foreach (var window in Windows(dragging))
            {
                if (old.Bottom >= window.Top - SnapDistance && old.Top <= window.Bottom + SnapDistance)
                {
                    xs.Add(window.Left); xs.Add(window.Right);
                }
                if (old.Right >= window.Left - SnapDistance && old.Left <= window.Right + SnapDistance)
                {
                    ys.Add(window.Top); ys.Add(window.Bottom);
                }
            }
            int x = AlignAxis(old.Left, old.Right, size.Width, xs, dragging);
            int y = AlignAxis(old.Top, old.Bottom, size.Height, ys, dragging);
            x = Math.Max(area.Left, Math.Min(area.Right - size.Width, x));
            y = Math.Max(area.Top, Math.Min(area.Bottom - size.Height, y));
            return new Rectangle(x, y, size.Width, size.Height);
        }

        internal static int AlignAxis(int start, int end, int size, IEnumerable<int> edges, bool dragging)
        {
            var best = SnapDistance + 1;
            var result = start + (end - start - size) / 2;
            foreach (var edge in edges)
            {
                var fromStart = Math.Abs(start - edge);
                var fromEnd = Math.Abs(end - edge);
                if (fromStart < best) { best = fromStart; result = edge; }
                if (fromEnd < best) { best = fromEnd; result = edge - size; }
            }
            if (best > SnapDistance && dragging) return start;
            return result;
        }
    }
}
