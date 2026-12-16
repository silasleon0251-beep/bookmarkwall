using System;
using System.Collections.Generic;
using System.IO;

namespace BookmarkWall.Host
{
    internal sealed class HostPaths
    {
        public string UserData { get; }
        public string SettingsFile => Path.Combine(UserData, "settings.json");
        public string LibraryFile => Path.Combine(UserData, "library.json");
        public string LocalFile => Path.Combine(UserData, "local.json");
        public string ImportedFile => Path.Combine(UserData, "imported.json");
        public string WidgetIndexFile => Path.Combine(UserData, "widget-index.json");
        public string WidgetSourcesFile => Path.Combine(UserData, "widget-sources.json");
        public string WidgetHostIndexFile => Path.Combine(UserData, "widget-index.host.json");
        public string WidgetStateFile => Path.Combine(UserData, "widget-state.json");
        public string WidgetCommandsFile => Path.Combine(UserData, "widget-commands.json");
        public string FaviconDir => Path.Combine(UserData, "cache", "favicons");
        public string IconDir => Path.Combine(UserData, "icons");
        public string LogDir => Path.Combine(UserData, "logs");

        public HostPaths()
        {
            var overridePath = Environment.GetEnvironmentVariable("BOOKMARKWALL_USER_DATA");
            UserData = !string.IsNullOrWhiteSpace(overridePath)
                ? Path.GetFullPath(overridePath)
                : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "BookmarkWall");
            Directory.CreateDirectory(UserData);
            Directory.CreateDirectory(FaviconDir);
            Directory.CreateDirectory(LogDir);
        }

        public string ElectronAppPath
        {
            get { return Environment.GetEnvironmentVariable("BOOKMARKWALL_ELECTRON_APP"); }
        }

        public string FindElectronExecutable()
        {
            var fromEnv = Environment.GetEnvironmentVariable("BOOKMARKWALL_ELECTRON_EXE");
            if (!string.IsNullOrWhiteSpace(fromEnv) && File.Exists(fromEnv)) return fromEnv;

            // Portable launchers extract their binaries to a temporary directory.
            // Reopen through the original package so the host stays on the same version.
            var portable = Environment.GetEnvironmentVariable("PORTABLE_EXECUTABLE_FILE");
            if (!string.IsNullOrWhiteSpace(portable) && File.Exists(portable)) return portable;

            var candidates = new List<string>
            {
                Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "书签墙.exe"),
                Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "..", "书签墙.exe"),
                Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "..", "..", "书签墙.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "bookmarkwall", "书签墙.exe")
            };
            foreach (var candidate in candidates)
            {
                var full = Path.GetFullPath(candidate);
                if (File.Exists(full)) return full;
            }
            return null;
        }
    }
}
