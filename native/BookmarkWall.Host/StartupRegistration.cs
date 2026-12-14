using System;
using System.IO;
using Microsoft.Win32;

namespace BookmarkWall.Host
{
    internal static class StartupRegistration
    {
        private const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
        private const string ValueName = "BookmarkWallHost";

        public static void Apply(bool enabled)
        {
            try
            {
                using (var key = Registry.CurrentUser.OpenSubKey(RunKey, true))
                {
                    if (key == null) return;
                    if (enabled)
                    {
                        var exe = System.Reflection.Assembly.GetEntryAssembly().Location;
                        key.SetValue(ValueName, "\"" + exe + "\" --startup");
                    }
                    else
                    {
                        key.DeleteValue(ValueName, false);
                    }
                }
            }
            catch (Exception ex)
            {
                HostLog.Warn("startup registration failed: " + ex.Message);
            }
        }
    }

    internal sealed class SingleInstance : IDisposable
    {
        private readonly System.Threading.Mutex _mutex;
        public bool IsFirst { get; }

        public SingleInstance()
        {
            bool created;
            _mutex = new System.Threading.Mutex(true, "Local\\BookmarkWall.Host", out created);
            IsFirst = created;
        }

        public void Dispose()
        {
            try
            {
                if (IsFirst) _mutex.ReleaseMutex();
                _mutex.Dispose();
            }
            catch
            {
                /* ignore */
            }
        }
    }
}
