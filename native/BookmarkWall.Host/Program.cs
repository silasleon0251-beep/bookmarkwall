using System;
using System.Runtime.InteropServices;
using System.Windows.Forms;

namespace BookmarkWall.Host
{
    internal static class Program
    {
        [DllImport("user32.dll")]
        private static extern bool SetProcessDpiAwarenessContext(IntPtr value);

        [DllImport("user32.dll")]
        private static extern bool SetProcessDPIAware();

        [STAThread]
        private static void Main(string[] args)
        {
            try
            {
                if (!SetProcessDpiAwarenessContext(new IntPtr(-4))) SetProcessDPIAware();
            }
            catch
            {
                try
                {
                    SetProcessDPIAware();
                }
                catch
                {
                    /* DPI fallback */
                }
            }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new HostApplicationContext(args));
        }
    }
}
