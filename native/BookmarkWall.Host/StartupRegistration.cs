using System;
using System.Threading;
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
        private readonly Mutex _mutex;
        private readonly EventWaitHandle _openRequested;
        private RegisteredWaitHandle _listener;
        public bool IsFirst { get; }

        public SingleInstance()
        {
            var name = "Local\\BookmarkWall.Host" + Environment.GetEnvironmentVariable("BOOKMARKWALL_TEST_INSTANCE");
            _openRequested = new EventWaitHandle(false, EventResetMode.AutoReset, name + ".OpenMain");
            _mutex = new Mutex(true, name, out var created);
            IsFirst = created;
        }

        public void RequestOpen()
        {
            _openRequested.Set();
        }

        public void ListenForOpen(Action open)
        {
            _listener = ThreadPool.RegisterWaitForSingleObject(_openRequested, (_, __) => open(), null, Timeout.Infinite, false);
        }

        public void Dispose()
        {
            _listener?.Unregister(null);
            _openRequested.Dispose();
            if (IsFirst) _mutex.ReleaseMutex();
            _mutex.Dispose();
        }
    }
}
