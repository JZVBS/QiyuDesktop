using System.Drawing.Drawing2D;
using System.Runtime.InteropServices;

namespace Qiyu;

internal sealed class TrayMenu : ContextMenuStrip
{
    [DllImport("dwmapi.dll")]
    static extern int DwmSetWindowAttribute(nint hwnd,int attribute,ref int value,int size);

    public TrayMenu()
    {
        ShowImageMargin=false;
        if(!SystemInformation.HighContrast)Renderer=new SurfaceRenderer();
    }
    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        if(Renderer is not SurfaceRenderer)return;
        int radius=2;
        DwmSetWindowAttribute(Handle,33,ref radius,4);
    }
    protected override void OnOpening(System.ComponentModel.CancelEventArgs e)
    {
        Prepare();
        base.OnOpening(e);
    }
    internal void Prepare()
    {
        if(Renderer is not SurfaceRenderer)return;
        int px(int n)=>(int)Math.Round(n*DeviceDpi/96f);
        Padding=new Padding(0,px(6),0,px(6));
        MinimumSize=new Size(px(218),0);
        foreach(ToolStripItem item in Items)
            if(item is ToolStripMenuItem)item.Padding=new Padding(px(21),px(6),px(15),px(6));
    }

    sealed class SurfaceRenderer : ToolStripProfessionalRenderer
    {
        public SurfaceRenderer(){RoundedEdges=false;}
        protected override void OnRenderToolStripBackground(ToolStripRenderEventArgs e)
        {
            var bounds=e.ToolStrip.ClientRectangle;
            if(bounds.IsEmpty)return;
            using var brush=new LinearGradientBrush(bounds,Color.FromArgb(42,66,94),Color.FromArgb(19,36,59),65);
            e.Graphics.FillRectangle(brush,bounds);
        }
        protected override void OnRenderToolStripBorder(ToolStripRenderEventArgs e)
        {
            var s=e.ToolStrip.ClientSize;
            using var edge=new Pen(Color.FromArgb(64,211,235,255));
            e.Graphics.DrawRectangle(edge,0,0,s.Width-1,s.Height-1);
        }
        protected override void OnRenderSeparator(ToolStripSeparatorRenderEventArgs e)
        {
            var x=(e.ToolStrip?.DeviceDpi??96)/6;
            using var line=new Pen(Color.FromArgb(38,219,238,255));
            e.Graphics.DrawLine(line,x,e.Item.Height/2,e.Item.Width-x,e.Item.Height/2);
        }
        protected override void OnRenderItemText(ToolStripItemTextRenderEventArgs e)
        {
            int x=(int)((e.ToolStrip?.DeviceDpi??96)*43/96f);
            e.TextRectangle=new Rectangle(x,0,e.Item.Width-x-6,e.Item.Height);
            e.TextColor=e.Item.Name=="exit"?Color.FromArgb(255,192,200):Color.FromArgb(240,247,255);
            e.TextFormat=TextFormatFlags.SingleLine|TextFormatFlags.VerticalCenter|TextFormatFlags.NoPrefix;
            base.OnRenderItemText(e);
        }
        protected override void OnRenderMenuItemBackground(ToolStripItemRenderEventArgs e)
        {
            var item=e.Item;
            var g=e.Graphics;
            var state=g.Save();
            try
            {
                bool exit=item.Name=="exit";
                float unit=(e.ToolStrip?.DeviceDpi??96)/96f;
                g.SmoothingMode=SmoothingMode.AntiAlias;
                if(item.Selected || item.Pressed)
                {
                    int gap=(int)(6*unit),r=(int)(9*unit);
                    using var tint=new SolidBrush(exit?Color.FromArgb(38,251,108,136):Color.FromArgb(44,138,201,255));
                    g.FillRoundedRectangle(tint,new Rectangle(gap,1,item.Width-2*gap,item.Height-2),new Size(r,r));
                }
                g.TranslateTransform(16*unit,(item.Height-18*unit)*.5f);
                g.ScaleTransform(unit,unit);
                using var pen=new Pen(exit?Color.FromArgb(255,181,188):Color.FromArgb(192,218,243),1.4f)
                    {StartCap=LineCap.Round,EndCap=LineCap.Round,LineJoin=LineJoin.Round};
                void Line(int x,int y,int a,int b)=>g.DrawLine(pen,x,y,a,b);
                void Box(int x,int y,int w,int h)=>g.DrawRoundedRectangle(pen,new Rectangle(x,y,w,h),new Size(1,1));
                switch(item.Name)
                {
                    case "visibility":
                        g.DrawArc(pen,0,4,18,18,207,126);g.DrawArc(pen,0,-4,18,18,27,126);
                        g.DrawEllipse(pen,7,7,4,4);break;
                    case "refresh":
                        g.DrawArc(pen,2,2,14,14,-37,298);Line(15,1,15,5);Line(15,5,11,5);break;
                    case "desktop":
                        g.DrawPolygon(pen,new Point[]{new(2,3),new(7,3),new(9,5),new(16,5),new(16,15),new(2,15)});break;
                    case "next": Line(5,4,12,9);Line(12,9,5,14);Line(15,4,15,14);break;
                    case "wall":
                        Box(2,3,14,12);Line(2,13,6,9);Line(6,9,9,12);Line(9,12,13,8);Line(13,8,16,11);
                        g.DrawEllipse(pen,6,6,1,1);break;
                    case "settings":
                        Line(2,5,5,5);Line(9,5,16,5);Line(2,13,9,13);Line(13,13,16,13);
                        g.DrawEllipse(pen,5,3,4,4);g.DrawEllipse(pen,9,11,4,4);break;
                    case "widgets":Box(2,2,8,6);Box(13,2,3,6);Box(2,11,4,5);Box(9,11,7,5);break;
                    case "exit":g.DrawArc(pen,2,2,14,14,-58,296);Line(9,1,9,8);break;
                }
            }
            finally{g.Restore(state);}
        }
    }
}
