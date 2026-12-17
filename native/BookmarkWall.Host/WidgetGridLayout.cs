using System;
using System.Drawing;

namespace BookmarkWall.Host
{
    internal struct WidgetGridLayout
    {
        public int Columns { get; private set; }
        public int Rows { get; private set; }
        public int Capacity => Columns * Rows;
        private int _width;
        private int _height;
        private const int Margin = 12;
        private const int Gap = 6;
        public const int PageBarHeight = 28;

        public static WidgetGridLayout ForSize(Size size)
        {
            var width = Math.Max(1, size.Width - Margin * 2);
            var height = Math.Max(1, size.Height - PageBarHeight - 12);
            return new WidgetGridLayout
            {
                _width = width,
                _height = height,
                Columns = Math.Max(3, Math.Min(8, (width + Gap) / (84 + Gap))),
                Rows = Math.Max(2, Math.Min(8, (height + Gap + 53) / (106 + Gap)))
            };
        }

        public Rectangle Cell(int column, int row)
        {
            // Divide the available space evenly, including any remaining pixels.
            var left = Margin + column * (_width + Gap) / Columns;
            var right = Margin + (column + 1) * (_width + Gap) / Columns - Gap;
            var top = 6 + row * (_height + Gap) / Rows;
            var bottom = 6 + (row + 1) * (_height + Gap) / Rows - Gap;
            return Rectangle.FromLTRB(left, top, Math.Max(left + 1, right), Math.Max(top + 1, bottom));
        }

        public static int PageForAnchor(int anchor, int count, int capacity)
        {
            return Math.Max(0, Math.Min(Math.Max(0, (count - 1) / capacity), anchor / capacity));
        }
    }
}
