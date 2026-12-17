using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;

namespace BookmarkWall.Host
{
    // Draw the same rounded controls in light and dark themes.
    internal sealed class WidgetButton : Button
    {
        private readonly Func<WidgetPalette> _palette;
        private bool _hover;
        private bool _selected;
        public bool Quiet { get; set; }
        public bool Selected
        {
            get => _selected;
            set { if (_selected == value) return; _selected = value; Invalidate(); }
        }

        public WidgetButton(Func<WidgetPalette> palette)
        {
            _palette = palette;
            FlatStyle = FlatStyle.Flat;
            FlatAppearance.BorderSize = 0;
            UseVisualStyleBackColor = false;
            SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint |
                ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
        }

        protected override void OnMouseEnter(EventArgs e) { base.OnMouseEnter(e); _hover = true; Invalidate(); }
        protected override void OnMouseLeave(EventArgs e) { base.OnMouseLeave(e); _hover = false; Invalidate(); }
        protected override void OnPaint(PaintEventArgs e)
        {
            var p = _palette();
            var g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.Clear(p.Background);
            var rect = new Rectangle(1, 1, Width - 3, Height - 3);
            if (rect.Width <= 0 || rect.Height <= 0) return;
            using (var shape = BookmarkList.RoundRect(rect, 8))
            using (var fill = new SolidBrush(_selected || _hover ? p.Hover : Quiet ? p.Background : p.Background2))
            using (var border = new Pen(p.Border))
            {
                g.FillPath(fill, shape);
                if (!Quiet && !_selected && !_hover) g.DrawPath(border, shape);
            }
            var color = _selected ? p.Accent : p.TextSoft;
            TextRenderer.DrawText(g, Text, Font, ClientRectangle, color,
                TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis | TextFormatFlags.SingleLine);
            if (Focused && ShowFocusCues)
                ControlPaint.DrawFocusRectangle(g, Rectangle.Inflate(ClientRectangle, -4, -4), color, p.Background);
        }
    }
}
