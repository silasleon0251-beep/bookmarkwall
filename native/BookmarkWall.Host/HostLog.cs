using System;
using System.IO;
using System.Text;

namespace BookmarkWall.Host
{
    internal static class HostLog
    {
        private static readonly object Gate = new object();
        private static HostPaths _paths;

        public static void Init(HostPaths paths)
        {
            _paths = paths;
        }

        public static void Info(string message)
        {
            Write("INFO", message);
        }

        public static void Warn(string message)
        {
            Write("WARN", message);
        }

        public static void Error(string message, Exception error = null)
        {
            Write("ERROR", error == null ? message : message + " | " + error.Message);
        }

        private static void Write(string level, string message)
        {
            if (_paths == null) return;
            try
            {
                lock (Gate)
                {
                    var file = Path.Combine(_paths.LogDir, "host.log");
                    if (File.Exists(file) && new FileInfo(file).Length > 2 * 1024 * 1024)
                    {
                        File.Copy(file, file + ".1", true);
                        File.Delete(file);
                    }
                    File.AppendAllText(
                        file,
                        DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + " [" + level + "] " + message + Environment.NewLine,
                        Encoding.UTF8);
                }
            }
            catch
            {
                /* logging must never break the host */
            }
        }
    }
}
