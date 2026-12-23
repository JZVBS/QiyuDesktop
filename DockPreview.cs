using System.Drawing.Drawing2D;
using System.Runtime.InteropServices;

namespace Qiyu;

// Only DWM holds the source pixels. Each relationship lives exactly as long as
// its visible page. The desktop WebView receives no pictures or window handles.
internal sealed class DockPreview : Form
{
    [StructLayout(LayoutKind.Sequential)]
    struct Rect { internal int Left,Top,Right,Bottom; }
    [StructLayout(LayoutKind.Sequential)]
    struct Placement
    {
        internal int Length,Flags,ShowCommand;
        internal Point MinPosition,MaxPosition;
        internal Rect Normal;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct Thumbnail
    {
        internal uint Flags;
        internal Rect Destination,Source;
        internal byte Opacity;
        internal int Visible,ClientOnly;
    }
    [DllImport("dwmapi.dll")] static extern int DwmRegisterThumbnail(nint target,nint source,out nint thumbnail);
    [DllImport("dwmapi.dll")] static extern int DwmUnregisterThumbnail(nint thumbnail);
    [DllImport("dwmapi.dll")] static extern int DwmQueryThumbnailSourceSize(nint thumbnail,out Size size);
    [DllImport("dwmapi.dll")] static extern int DwmUpdateThumbnailProperties(nint thumbnail,ref Thumbnail properties);
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(nint hwnd,int key,ref int value,int length);
    [DllImport("user32.dll")] static extern bool GetWindowDisplayAffinity(nint hwnd,out uint affinity);
    [DllImport("user32.dll")] static extern bool IsIconic(nint hwnd);
    [DllImport("user32.dll")] static extern uint GetDpiForWindow(nint hwnd);
    [DllImport("user32.dll")] static extern bool GetWindowPlacement(nint hwnd,ref Placement placement);
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);

    sealed class Card(RunningApps.Window window)
    {
        internal RunningApps.Window Window=window;
        internal Rectangle Area,Image;
        internal nint Thumb;
        internal Size Source;
        internal uint Dpi;
        internal bool Minimized=IsIconic(window.Handle);
    }
    readonly List<Card> cards=[];
    readonly System.Windows.Forms.Timer guard=new(){Interval=55};
    RunningApps.Group? group;
    Bitmap? appIcon;
    Rectangle anchor,workspace,previous,next;
    double zoom;
    int page,pageSize,hover=-1,down=-1,ticks;
    long outside;
    nint foreground;
    internal string? ScreenKey {get;private set;}
    internal string? GroupId=>group?.Id;
    internal event Action<RunningApps.Window>? Selected;

    protected override bool ShowWithoutActivation=>true;
    protected override CreateParams CreateParams
    {
        get {var cp=base.CreateParams;cp.ExStyle|=0x08000080;return cp;} // NOACTIVATE | TOOLWINDOW
    }
    protected override void WndProc(ref Message m)
    {
        if(m.Msg==0x21){m.Result=3;return;} // MA_NOACTIVATE
        base.WndProc(ref m);
    }
    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        int round=2;
        DwmSetWindowAttribute(Handle,33,ref round,4);
    }
    internal DockPreview()
    {
        ShowInTaskbar=false;
        FormBorderStyle=FormBorderStyle.None;
        AutoScaleMode=AutoScaleMode.None;
        StartPosition=FormStartPosition.Manual;
        TopMost=true;
        DoubleBuffered=true;
        BackColor=Color.FromArgb(27,38,59);
        Cursor=Cursors.Hand;
        guard.Tick+=(_,_)=>Guard();
    }
    int Px(double value)=>(int)Math.Round(value*zoom);
    int Pages=>group==null?0:(group.Windows.Count+pageSize-1)/pageSize;
    internal void Present(string key, RunningApps.Group app, Rectangle work, Rectangle button, double scale)
    {
        if(app.Windows.Count==0 || work.Width<210 || button.Top-work.Top<145)return;
        if(Visible && ScreenKey==key && group?.Id==app.Id && anchor==button){outside=0;return;}
        Dismiss();
        ScreenKey=key; group=app; anchor=button; workspace=work;
        zoom=Math.Min(Math.Clamp(scale,.85,3.5),Math.Min((button.Top-work.Top)/225d,work.Width/300d));
        page=0;
        int capacity=Math.Clamp((work.Width-Px(40))/Px(250),1,4);
        int pages=(app.Windows.Count+capacity-1)/capacity;
        pageSize=(app.Windows.Count+pages-1)/pages;
        if(app.Icon.StartsWith("data:image/",StringComparison.Ordinal))
        {
            try
            {
                using var data=new MemoryStream(Convert.FromBase64String(app.Icon[(app.Icon.IndexOf(',')+1)..]));
                using var src=Image.FromStream(data);
                appIcon=new Bitmap(src);
            }
            catch(ArgumentException){}
            catch(FormatException){}
        }
        foreground=DockAlerts.GetForegroundWindow();
        BuildPage();
        outside=0;
        guard.Start();
    }

    void BuildPage()
    {
        ReleaseCards();
        if(group==null)return;
        int offset=page*pageSize, count=Math.Min(pageSize,group.Windows.Count-offset);
        // Register while hidden so the first visible frame has the correct shape.
        for(int i=0;i<count;i++)
        {
            var card=new Card(group.Windows[offset+i]);
            cards.Add(card);
            if(RunningApps.Available(card.Window) &&
                !(GetWindowDisplayAffinity(card.Window.Handle,out uint affinity) && affinity!=0) &&
                DwmRegisterThumbnail(Handle,card.Window.Handle,out var thumb)==0)
            {
                card.Thumb=thumb;
                Measure(card);
            }
        }
        hover=down=-1;
        ArrangeCards();
    }

    // Use a gently saturating scale: two windows of the same aspect ratio still
    // get different sizes. Normalize at the source DPI, then size at the dock DPI.
    Size SingleImage(Card card,int maxWidth,int maxHeight)
    {
        Size size=card.Source;
        if(card.Minimized && (size.IsEmpty || size.Height<50))
        {
            var p=new Placement{Length=Marshal.SizeOf<Placement>()};
            if(GetWindowPlacement(card.Window.Handle,ref p))
                size=new Size(p.Normal.Right-p.Normal.Left,p.Normal.Bottom-p.Normal.Top);
        }
        if(size.Width<=0 || size.Height<=0)
            return new Size(Math.Min(maxWidth,Px(174)),Math.Min(maxHeight,Px(92)));
        int edge=Math.Max(size.Width,size.Height);
        double length=edge*96.0/(card.Dpi==0?96:card.Dpi);
        double preferred=100+310*(1-Math.Exp(-length/1450));
        double scale=Math.Min(preferred*zoom/edge,Math.Min(maxWidth/(double)size.Width,maxHeight/(double)size.Height));
        // Only very narrow windows need extra room for the title and click target.
        int w=Math.Max(Px(123),(int)Math.Round(size.Width*scale));
        int h=Math.Max(Px(card.Thumb==0?88:55),(int)Math.Round(size.Height*scale));
        return new Size(Math.Min(maxWidth,w),Math.Min(maxHeight,h));
    }
    void ArrangeCards()
    {
        if(group==null || cards.Count==0)return;
        int count=cards.Count;
        int pad=Px(9), gap=Px(6), header=Px(34);
        int inset=Px(5),caption=Px(24);
        int width,cw,ch;
        if(group.Windows.Count==1)
        {
            int maxWidth=workspace.Width-4*pad-2*inset;
            int available=anchor.Top-workspace.Top-header-3*pad-2*inset-caption;
            int maxHeight=Math.Min(available,Math.Min(Px(346),(int)(workspace.Height*.37)));
            var image=SingleImage(cards[0],maxWidth,maxHeight);
            cw=image.Width+2*inset;
            ch=image.Height+2*inset+caption;
            width=2*pad+cw;
        }
        else
        {
            // A short final page shares the same frame so its arrows stay under the pointer.
            width=Math.Min(workspace.Width-2*pad,pad*2+pageSize*Px(228)+(pageSize-1)*gap);
            cw=(width-2*pad-(count-1)*gap)/count;
            ch=Px(156);
        }
        int height=header+pad+ch;
        int left=Math.Clamp(anchor.Left+(anchor.Width-width)/2,workspace.Left+pad,workspace.Right-pad-width);
        var target=new Rectangle(left,anchor.Top-Px(9)-height,width,height);
        if(Bounds!=target)Bounds=target;
        if(!Visible)Show();
        if(Bounds!=target)Bounds=target;
        previous=next=Rectangle.Empty;
        if(Pages>1)
        {
            next=new Rectangle(width-pad-Px(26),Px(3),Px(26),header-Px(5));
            previous=next;previous.Offset(-Px(67),0);
        }
        for(int i=0;i<count;i++)
        {
            var card=cards[i];
            card.Area=new Rectangle(pad+i*(cw+gap),header,cw,ch);
            card.Image=Rectangle.Inflate(card.Area,-inset,-inset);
            card.Image.Height-=caption;
            Fit(card);
        }
        Invalidate();
    }
    static void Detach(Card card)
    {
        if(card.Thumb!=0)DwmUnregisterThumbnail(card.Thumb);
        card.Thumb=0;
        card.Source=Size.Empty;
    }
    static bool Measure(Card card)
    {
        if(card.Thumb==0)return false;
        if(DwmQueryThumbnailSourceSize(card.Thumb,out var size)!=0 || size.Width<=0 || size.Height<=0)
        {Detach(card);return true;}
        uint dpi=GetDpiForWindow(card.Window.Handle);
        if(card.Source==size && card.Dpi==dpi)return false;
        card.Source=size;
        card.Dpi=dpi;
        return true;
    }
    static void Fit(Card card)
    {
        if(card.Thumb==0)return;
        var size=card.Source;
        var box=card.Image;
        double ratio=Math.Min((double)box.Width/size.Width,(double)box.Height/size.Height);
        int w=Math.Max(1,(int)Math.Round(size.Width*ratio)),h=Math.Max(1,(int)Math.Round(size.Height*ratio));
        int x=box.Left+(box.Width-w)/2,y=box.Top+(box.Height-h)/2;
        var props=new Thumbnail{
            Flags=1|4|8|16, Destination=new Rect{Left=x,Top=y,Right=x+w,Bottom=y+h},
            Opacity=255,Visible=1,ClientOnly=0
        };
        if(DwmUpdateThumbnailProperties(card.Thumb,ref props)!=0)Detach(card);
    }
    void Guard()
    {
        if(!Visible || group==null || (GetAsyncKeyState(27)&0x8000)!=0 ||
            DockAlerts.GetForegroundWindow()!=foreground){Dismiss();return;}
        var pt=Cursor.Position;
        bool onPreview=Bounds.Contains(pt);
        bool onButton=anchor.Contains(pt);
        bool bridge=pt.Y>=Bottom && pt.Y<anchor.Top && pt.X>=anchor.Left-Px(30) && pt.X<=anchor.Right+Px(30);
        if(onPreview||onButton)outside=0;
        else if(outside==0)outside=Environment.TickCount64;
        else if(Environment.TickCount64-outside>(bridge?650:180)){Dismiss();return;}
        if(++ticks%6!=0)return;
        RefreshSources();
    }
    void RefreshSources()
    {
        bool changed=false;
        foreach(var card in cards)
        {
            if(!RunningApps.Available(card.Window)){Dismiss();return;}
            if(GetWindowDisplayAffinity(card.Window.Handle,out uint affinity) && affinity!=0)
            {
                if(card.Thumb!=0){Detach(card);changed=true;}
                continue;
            }
            bool minimized=IsIconic(card.Window.Handle);
            changed|=Measure(card);
            if(minimized!=card.Minimized){card.Minimized=minimized;changed=true;}
        }
        if(changed)ArrangeCards();
    }
    internal void Sync(RunningApps.Group? updated)
    {
        if(group==null)return;
        if(updated==null || updated.Id!=group.Id || updated.Windows.Count!=group.Windows.Count ||
            updated.Windows.Where((w,i)=>w.Handle!=group.Windows[i].Handle || w.Owner!=group.Windows[i].Owner).Any())
        {Dismiss();return;}
        group=updated;
        for(int i=0;i<cards.Count;i++)cards[i].Window=updated.Windows[page*pageSize+i];
        Invalidate();
    }
    void ReleaseCards()
    {
        foreach(var card in cards)Detach(card);
        cards.Clear();
    }
    internal void Dismiss()
    {
        guard.Stop();
        ReleaseCards();
        if(Visible)Hide();
        appIcon?.Dispose();appIcon=null;
        ScreenKey=null;group=null;
    }
    protected override void Dispose(bool disposing)
    {
        if(disposing && !IsDisposed){Dismiss();guard.Dispose();}
        base.Dispose(disposing);
    }
    int Hit(Point pt)=>previous.Contains(pt)?-2:next.Contains(pt)?-3:cards.FindIndex(c=>c.Area.Contains(pt));
    protected override void OnMouseMove(MouseEventArgs e)
    {
        int hit=Hit(e.Location);
        if(hover!=hit){hover=hit;Cursor=hit==-1?Cursors.Default:Cursors.Hand;Invalidate();}
        base.OnMouseMove(e);
    }
    protected override void OnMouseLeave(EventArgs e){hover=-1;Invalidate();base.OnMouseLeave(e);}
    protected override void OnMouseDown(MouseEventArgs e)
    {
        down=e.Button==MouseButtons.Left?Hit(e.Location):-1;
        base.OnMouseDown(e);
    }
    void Turn(int direction)
    {
        if(Pages<=1)return;
        page=(page+direction+Pages)%Pages;
        BuildPage();
    }
    protected override void OnMouseWheel(MouseEventArgs e)=>Turn(-Math.Sign(e.Delta));
    protected override void OnMouseUp(MouseEventArgs e)
    {
        base.OnMouseUp(e);
        int hit=down;down=-1;
        if(e.Button!=MouseButtons.Left || hit!=Hit(e.Location))return;
        if(hit is -2 or -3){Turn(hit==-2?-1:1);return;}
        if(hit<0 || hit>=cards.Count)return;
        var win=cards[hit].Window;
        Dismiss();
        if(RunningApps.Available(win))Selected?.Invoke(win);
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        if(group==null || ClientSize.Width<1 || ClientSize.Height<1)return;
        var g=e.Graphics;
        g.SmoothingMode=SmoothingMode.AntiAlias;
        g.InterpolationMode=InterpolationMode.HighQualityBicubic;
        using var bg=new LinearGradientBrush(ClientRectangle,Color.FromArgb(47,63,89),Color.FromArgb(22,31,50),90f);
        g.FillRectangle(bg,ClientRectangle);
        using var title=new Font("Microsoft YaHei UI",Px(13),FontStyle.Bold,GraphicsUnit.Pixel);
        using var text=new Font("Microsoft YaHei UI",Px(12),FontStyle.Regular,GraphicsUnit.Pixel);
        var soft=Color.FromArgb(203,216,237);
        void Draw(string value,Font f,Color color,Rectangle box,bool center=false)
        {
            TextRenderer.DrawText(g,value,f,box,color,TextFormatFlags.NoPrefix|TextFormatFlags.SingleLine|
                TextFormatFlags.EndEllipsis|TextFormatFlags.VerticalCenter|TextFormatFlags.NoPadding|
                (center?TextFormatFlags.HorizontalCenter:0));
        }
        int x=Px(14),h=Px(34);
        if(appIcon!=null)
        {
            g.DrawImage(appIcon,new Rectangle(x,Px(8),Px(18),Px(18)));
            x+=Px(25);
        }
        int count=group.Windows.Count;
        int right=Pages>1?previous.Left-Px(6):Width-Px(14);
        if(count>1)
        {
            right-=Px(70);
            Draw(count+" 个窗口",text,soft,new Rectangle(right,0,Px(70),h),true);
        }
        Draw(group.Name,title,Color.White,new Rectangle(x,0,right-x,h));
        if(Pages>1)
        {
            Draw("‹",title,hover==-2?Color.White:soft,previous,true);
            Draw("›",title,hover==-3?Color.White:soft,next,true);
            Draw((page+1)+"/"+Pages,text,soft,Rectangle.FromLTRB(previous.Right,0,next.Left,h),true);
        }
        for(int i=0;i<cards.Count;i++)
        {
            var c=cards[i];bool over=i==hover;
            using var fill=new SolidBrush(over?Color.FromArgb(56,85,121):Color.FromArgb(22,32,50));
            using var edge=new Pen(over?Color.FromArgb(127,202,255):Color.FromArgb(60,255,255,255),over?Px(2):1);
            Size radius=new(Px(9),Px(9));
            g.FillRoundedRectangle(fill,c.Area,radius);
            g.DrawRoundedRectangle(edge,c.Area,radius);
            if(c.Thumb==0)
            {
                if(appIcon!=null)g.DrawImage(appIcon,new Rectangle(c.Image.Left+(c.Image.Width-Px(38))/2,c.Image.Top+c.Image.Height/2-Px(30),Px(38),Px(38)));
                Draw("暂时无法预览",text,soft,new Rectangle(c.Image.X,c.Image.Y+Px(26),c.Image.Width,c.Image.Height),true);
            }
            var label=new Rectangle(c.Area.X+Px(9),c.Image.Bottom,c.Area.Width-Px(18),Px(28));
            Draw((c.Minimized?"已最小化 · ":"")+c.Window.Title,text,over?Color.White:soft,label);
        }
    }
#if DEBUG
    internal int ThumbnailCount=>cards.Count(c=>c.Thumb!=0);
    internal Size TestImage=>cards[0].Image.Size;
    internal void TestRefresh()=>RefreshSources();
    internal void TestTurn()=>Turn(1);
    internal void TestClick(int index)
    {
        var area=cards[index].Area;
        var e=new MouseEventArgs(MouseButtons.Left,1,area.Left+4,area.Top+4,0);
        OnMouseDown(e); OnMouseUp(e);
    }
#endif
}
