using System;
using System.Drawing;
using Microsoft.Win32;

namespace BookmarkWall.Host
{
    internal sealed class WidgetPalette
    {
        public Color Background { get; set; }
        public Color Background2 { get; set; }
        public Color Text { get; set; }
        public Color TextSoft { get; set; }
        public Color Muted { get; set; }
        public Color Border { get; set; }
        public Color Hover { get; set; }
        public Color Tile { get; set; }
        public Color Accent { get; set; }
        public Color Accent2 { get; set; }
        public bool Light { get; set; }

        public static WidgetPalette Resolve(string theme)
        {
            if (theme == "system") theme = SystemIsLight() ? "light" : "dark";
            var p = new WidgetPalette();
            switch (theme)
            {
                case "light":
                    p.Light = true;
                    p.Background = Color.FromArgb(244, 247, 252);
                    p.Background2 = Color.FromArgb(232, 239, 249);
                    p.Text = Color.FromArgb(31, 43, 63);
                    p.TextSoft = Color.FromArgb(63, 78, 102);
                    p.Muted = Color.FromArgb(113, 128, 151);
                    p.Border = Color.FromArgb(206, 216, 231);
                    p.Hover = Color.FromArgb(223, 233, 247);
                    p.Tile = Color.FromArgb(255, 255, 255);
                    p.Accent = Color.FromArgb(57, 120, 226);
                    p.Accent2 = Color.FromArgb(124, 88, 224);
                    break;
                case "warm":
                    p.Background = Color.FromArgb(32, 24, 22);
                    p.Background2 = Color.FromArgb(49, 33, 28);
                    p.Text = Color.FromArgb(247, 232, 216);
                    p.TextSoft = Color.FromArgb(224, 202, 181);
                    p.Muted = Color.FromArgb(173, 145, 123);
                    p.Border = Color.FromArgb(79, 57, 46);
                    p.Hover = Color.FromArgb(63, 43, 35);
                    p.Tile = Color.FromArgb(72, 50, 39);
                    p.Accent = Color.FromArgb(235, 158, 92);
                    p.Accent2 = Color.FromArgb(214, 98, 104);
                    break;
                case "cool":
                    p.Background = Color.FromArgb(15, 27, 36);
                    p.Background2 = Color.FromArgb(20, 40, 50);
                    p.Text = Color.FromArgb(220, 240, 244);
                    p.TextSoft = Color.FromArgb(183, 216, 222);
                    p.Muted = Color.FromArgb(126, 160, 170);
                    p.Border = Color.FromArgb(48, 78, 89);
                    p.Hover = Color.FromArgb(30, 59, 68);
                    p.Tile = Color.FromArgb(35, 67, 78);
                    p.Accent = Color.FromArgb(87, 202, 198);
                    p.Accent2 = Color.FromArgb(84, 145, 230);
                    break;
                case "paper":
                    p.Light = true;
                    p.Background = Color.FromArgb(240, 232, 214);
                    p.Background2 = Color.FromArgb(225, 213, 190);
                    p.Text = Color.FromArgb(51, 42, 32);
                    p.TextSoft = Color.FromArgb(86, 70, 51);
                    p.Muted = Color.FromArgb(132, 111, 86);
                    p.Border = Color.FromArgb(196, 175, 142);
                    p.Hover = Color.FromArgb(226, 213, 190);
                    p.Tile = Color.FromArgb(250, 244, 230);
                    p.Accent = Color.FromArgb(164, 104, 63);
                    p.Accent2 = Color.FromArgb(119, 132, 80);
                    break;
                default:
                    p.Background = Color.FromArgb(16, 23, 36);
                    p.Background2 = Color.FromArgb(24, 35, 55);
                    p.Text = Color.FromArgb(226, 235, 249);
                    p.TextSoft = Color.FromArgb(198, 212, 233);
                    p.Muted = Color.FromArgb(132, 150, 177);
                    p.Border = Color.FromArgb(48, 64, 88);
                    p.Hover = Color.FromArgb(32, 49, 76);
                    p.Tile = Color.FromArgb(33, 48, 72);
                    p.Accent = Color.FromArgb(106, 168, 255);
                    p.Accent2 = Color.FromArgb(181, 123, 255);
                    break;
            }
            return p;
        }

        private static bool SystemIsLight()
        {
            try
            {
                using (var key = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize"))
                {
                    var value = key?.GetValue("AppsUseLightTheme");
                    return value != null && Convert.ToInt32(value) == 1;
                }
            }
            catch
            {
                return false;
            }
        }

        public static Color HueColor(string key)
        {
            unchecked
            {
                var hash = 17;
                foreach (var ch in key ?? "") hash = hash * 31 + ch;
                var hue = Math.Abs(hash % 360);
                return ColorFromHsl(hue / 360f, 0.48f, 0.38f);
            }
        }

        private static Color ColorFromHsl(float h, float s, float l)
        {
            float r, g, b;
            if (s == 0) r = g = b = l;
            else
            {
                var q = l < 0.5f ? l * (1 + s) : l + s - l * s;
                var p = 2 * l - q;
                r = HueToRgb(p, q, h + 1f / 3f);
                g = HueToRgb(p, q, h);
                b = HueToRgb(p, q, h - 1f / 3f);
            }
            return Color.FromArgb((int)(r * 255), (int)(g * 255), (int)(b * 255));
        }

        private static float HueToRgb(float p, float q, float t)
        {
            if (t < 0) t += 1;
            if (t > 1) t -= 1;
            if (t < 1f / 6f) return p + (q - p) * 6 * t;
            if (t < 1f / 2f) return q;
            if (t < 2f / 3f) return p + (q - p) * (2f / 3f - t) * 6;
            return p;
        }
    }
}
