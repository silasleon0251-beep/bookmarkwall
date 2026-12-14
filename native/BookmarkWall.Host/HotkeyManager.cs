using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Windows.Forms;

namespace BookmarkWall.Host
{
    internal sealed class HotkeyManager : NativeWindow, IDisposable
    {
        private readonly Dictionary<int, Action> _callbacks = new Dictionary<int, Action>();
        private readonly Dictionary<int, string> _registered = new Dictionary<int, string>();

        public HotkeyManager()
        {
            var parameters = new CreateParams();
            CreateHandle(parameters);
        }

        public bool Register(int id, string accelerator, Action callback, out string message)
        {
            message = null;
            Unregister(id);
            if (string.IsNullOrWhiteSpace(accelerator))
            {
                message = "快捷键为空";
                return false;
            }
            uint modifiers;
            uint key;
            if (!TryParse(accelerator, out modifiers, out key))
            {
                message = "快捷键格式无效";
                return false;
            }
            try
            {
                if (!NativeMethods.RegisterHotKey(Handle, id, modifiers | 0x4000u, key))
                {
                    var error = new Win32Exception();
                    message = "被其他程序占用或格式无效：" + error.Message;
                    return false;
                }
                _callbacks[id] = callback;
                _registered[id] = accelerator.Trim();
                return true;
            }
            catch (Exception ex)
            {
                message = ex.Message;
                return false;
            }
        }

        public void Unregister(int id)
        {
            try
            {
                if (_registered.ContainsKey(id)) NativeMethods.UnregisterHotKey(Handle, id);
            }
            catch
            {
                /* ignore */
            }
            _registered.Remove(id);
            _callbacks.Remove(id);
        }

        protected override void WndProc(ref Message m)
        {
            if (m.Msg == NativeMethods.WM_HOTKEY)
            {
                var id = m.WParam.ToInt32();
                Action callback;
                if (_callbacks.TryGetValue(id, out callback))
                {
                    try
                    {
                        callback();
                    }
                    catch (Exception ex)
                    {
                        HostLog.Error("hotkey callback failed", ex);
                    }
                }
                return;
            }
            base.WndProc(ref m);
        }

        public static bool TryParse(string text, out uint modifiers, out uint key)
        {
            modifiers = 0;
            key = 0;
            var parts = text.Split(new[] { '+' }, StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length == 0) return false;
            foreach (var raw in parts)
            {
                var part = raw.Trim();
                var lower = part.ToLowerInvariant();
                if (lower == "control" || lower == "ctrl") modifiers |= NativeMethods.MOD_CONTROL;
                else if (lower == "alt") modifiers |= NativeMethods.MOD_ALT;
                else if (lower == "shift") modifiers |= NativeMethods.MOD_SHIFT;
                else if (lower == "win" || lower == "windows" || lower == "meta") modifiers |= NativeMethods.MOD_WIN;
                else
                {
                    Keys parsed;
                    if (!Enum.TryParse(part, true, out parsed)) return false;
                    key = (uint)parsed;
                }
            }
            return key != 0;
        }

        public void Dispose()
        {
            foreach (var id in new List<int>(_registered.Keys)) Unregister(id);
            try
            {
                DestroyHandle();
            }
            catch
            {
                /* ignore */
            }
        }
    }
}
