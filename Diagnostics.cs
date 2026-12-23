#if DEBUG
using Microsoft.Web.WebView2.Core;
using System.Text.Json;
using System.Runtime.InteropServices;

namespace Qiyu;
internal static partial class Diagnostics
{
    internal static string LastOpen = "";
    internal static string LastPreview = "";
    internal static readonly bool Multi=Environment.GetCommandLineArgs().Contains("--multi");
    static void CheckAssignments(Action<string> report)
    {
        var prefs=new Preferences{Layout=JsonSerializer.SerializeToElement(new{groups=new[]{new{id="g1"}}})};
        var displays=Enumerable.Range(1,4).Select(i=>new WidgetLayout.Monitor("d"+i,"屏幕"+i)).ToArray();
        prefs.Screens["d1"]=JsonSerializer.SerializeToElement(new{clock=new{x=5},noCalendar=true,windows=new{}});
        prefs.Screens["d2"]=JsonSerializer.SerializeToElement(new{clock=new{x=10},noCalendar=true,windows=new{g1=new{x=20}}});
        var plan=prefs.Widgets;
        plan.Connect(displays,prefs);
        if(plan.Owner("clock")!="d1"||plan.Owner("g1")!="d2"||plan.Owner("calendar")!="")throw new Exception("Migration failed");
        report("Legacy duplicates merged, solo group and hidden calendar retained true");
        plan.Assign("clock","d4",default,prefs.Layout);
        plan.Assign("volumes","d3",default,prefs.Layout);
        plan.Assign("launcher","d2",JsonSerializer.SerializeToElement(new{expanded=true}),prefs.Layout);
        plan=JsonSerializer.Deserialize<WidgetLayout>(JsonSerializer.Serialize(plan))!;
        foreach(int count in new[]{4,3,2,1,2,3,4})
        {
            plan.Connect(displays.Take(count).ToArray(),prefs);
            var targets=new[]{("clock",4),("volumes",3),("launcher",2),("g1",2)};
            foreach(var (item,index) in targets)
            {
                var match=plan.Displays.Where(d=>d.Key==plan.Owner(item)).ToArray();
                if(match.Length!=1 || match[0].Key!="d"+(count>=index?index:1))throw new Exception("Assignment "+item);
            }
            if(!plan.Expanded || plan.Owner("calendar")!="")throw new Exception("Hidden widget resurrected");
        }
        report("1 to 4 displays, saved assignment, unplug and reconnect true");
    }
    static async Task CheckScreens(TrayApp app,Action<string> report)
    {
        for(int i=0;i<75&&app.SurfaceCount<Screen.AllScreens.Length;i++)await Task.Delay(100);
        var views=app.ReadyViews();
        if(views.Length!=Screen.AllScreens.Length||views.Length<2)throw new Exception("Missing screens");
        var a=views[0];var b=views[1];var c=views[^1];
        async Task Verify(string name,params int[] expected)
        {
            await Task.Delay(450);
            int[] counts=new int[6];
            foreach(var web in views)
            {
                string json=await web.ExecuteScriptAsync("""
                [!clockBox.hidden,!$('#calendar').hidden,!volumes.hidden,!rail.hidden,!board.inert,!!$('.work-window')].map(Number)
                """);
                var values=JsonSerializer.Deserialize<int[]>(json)!;
                for(int i=0;i<6;i++)counts[i]+=values[i];
            }
            report(name+" ["+string.Join(",",counts)+"]");
            if(!expected.SequenceEqual(counts))throw new Exception("Unexpected widget copies: "+name);
        }
        report("Independent WebViews "+views.Length);
        await Verify("Initial",1,1,1,1,0,0);
        await a.ExecuteScriptAsync("changeClock('analog');widgetManager()");
        await Task.Delay(330);
        await a.ExecuteScriptAsync("document.querySelector('[data-field=monitor-clock]').click()");
        await Task.Delay(350);
        using(var stream=File.Create(Path.GetFullPath(@"out\screen-picker.jpg")))
            await a.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Jpeg,stream);
        await a.ExecuteScriptAsync("document.querySelectorAll('#choiceList .choiceOption')[1].click()");
        await Verify("Clock moved by manager",1,1,1,1,0,0);
        using(var stream=File.Create(Path.GetFullPath(@"out\widget-screens.jpg")))
            await a.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Jpeg,stream);
        if(await b.ExecuteScriptAsync("!clockBox.hidden && analogClock()")!="true")throw new Exception("Clock style lost");
        await b.ExecuteScriptAsync("setWidget('noClock',false)");
        await Verify("Clock hidden",0,1,1,1,0,0);
        await c.ExecuteScriptAsync("setWidget('noClock',true);setWidget('noDrives',true);open('launch')");
        await Verify("Move drives and open panel",1,1,1,0,1,0);
        if(await c.ExecuteScriptAsync("!volumes.hidden&&space.boardOpen&&!clockBox.hidden&&analogClock()")!="true")throw new Exception("Wrong target");
        await a.ExecuteScriptAsync("closePanel();open('launch');cfg.groups.push({id:'gtest',name:'示例',items:[]});save();openGroup(cfg.groups.at(-1))");
        await Verify("Recall panel, new group",1,1,1,0,1,1);
        await b.ExecuteScriptAsync("openGroup(cfg.groups.at(-1));setWidget('noCalendar',true)");
        await Verify("Move group and calendar",1,1,1,0,1,1);
        if(await b.ExecuteScriptAsync("!!$('.work-window')&&!$('#calendar').hidden")!="true")throw new Exception("Group transfer failed");
        await a.ExecuteScriptAsync("open('launch')");
        await Verify("Fold back to one rail",1,1,1,1,0,1);
        await b.ExecuteScriptAsync("closeGroup('gtest');setWidget('noRail',false)");
        await Verify("Hide group and rail",1,1,1,0,0,0);
        report("Passed");
    }
    internal static DiskTree.Volume[] SampleVolumes()
    {
        string folder=Path.GetFullPath(@"out\SampleDisk");
        string nested=Path.Combine(folder,"工作资料","创意设计");
        Directory.CreateDirectory(nested);
        Directory.CreateDirectory(Path.Combine(folder,"工作资料","年度计划"));
        Directory.CreateDirectory(Path.Combine(folder,"个人收藏"));
        for(int i=1;i<=63;i++){
            string sample=Path.Combine(folder,"个人收藏",$"旅行笔记 {i:00}.txt");
            if(!File.Exists(sample))File.WriteAllText(sample,"");
        }
        Directory.CreateDirectory(Path.Combine(folder,"素材库"));
        var file=Path.Combine(nested,"灵感清单.txt");
        if(!File.Exists(file))File.WriteAllText(file,"");
        const long gb=1073741824;
        return [new(folder,"系统盘","C:",136*gb,512*gb),
            new(folder,"工作资料","D:",742*gb,1024*gb),new(folder,"本地磁盘","E:",385*gb,1024*gb)];
    }
    sealed class Fixture : Form
    {
        protected override bool ShowWithoutActivation=>true;
        internal Fixture(int width,int height,bool taskbar=false)
        {
            FormBorderStyle=FormBorderStyle.None;
            Text="栖屿 · 提醒测试";
            ShowInTaskbar=taskbar;
            StartPosition=FormStartPosition.Manual;
            Bounds=new Rectangle(-14000,-14000,width,height);
            BackColor=Color.Teal;
            Show();
        }
    }
    [StructLayout(LayoutKind.Sequential)]
    struct FlashInfo {internal int Size;internal nint Hwnd;internal uint Flags,Count,Timeout;}
    [DllImport("user32.dll")] static extern bool FlashWindowEx(ref FlashInfo info);
    static async Task CheckShellFlash(Action<string> report)
    {
        using var shell=new ShellFlashes();
        using var source=new Fixture(500,320,true);
        bool received=false;
        shell.Flash+=hwnd=>{if(hwnd==source.Handle)received=true;};
        await Task.Delay(120);
        var info=new FlashInfo{Size=Marshal.SizeOf<FlashInfo>(),Hwnd=source.Handle,Flags=3,Count=1,Timeout=150};
        FlashWindowEx(ref info);
        for(int i=0;i<14 && !received;i++)await Task.Delay(55);
        info.Flags=0;
        FlashWindowEx(ref info);
        report("Windows flash delivered "+received);
        if(!received)throw new InvalidOperationException("Windows flash did not reach the shell listener");
    }
    static void CheckDock(TrayApp app,Action<string> report)
    {
        void Assert(bool ok,string name)
        {
            report(name+" "+ok.ToString().ToLowerInvariant());
            if(!ok)throw new InvalidOperationException(name);
        }
        Assert(app.Listening,"Shell event subscription");
        var fg=DockAlerts.GetForegroundWindow();
        using var a=new Fixture(840,420);
        using var b=new Fixture(350,650);
        var user=Environment.ProcessId;
        var alerts=new DockAlerts();
        var catalog=new Catalog();
        string path=@"C:\Demo\Weixin.exe";
        catalog.Targets.Add("pinned",path);
        var group=new RunningApps.Group(DockAlerts.AppId(path),path,"测试应用","");
        group.Windows.Add(new("first","微信 (3)",a.Handle,user));
        group.Windows.Add(new("second","日历",b.Handle,user));
        bool Marked()=>alerts.Marks(catalog).Contains(group.Id);
        alerts.Update([group],0);
        Assert(Marked() && alerts.Marks(catalog).Contains("pinned"),"Title and pinned badge");
        alerts.Dismiss(group.Id);
        alerts.Update([group],0);
        Assert(!Marked(),"Dismiss unchanged count");
        group.Windows[0]=group.Windows[0] with{Title="[4条新消息] 微信"};
        alerts.Update([group],0);
        Assert(Marked(),"New count raises badge again");
        alerts.Update([group],a.Handle);
        alerts.Update([group],0);
        Assert(!Marked(),"Focus clears without repeat");
        Assert(DockAlerts.Count("QQ.exe","QQ（12）")==12 && DockAlerts.Count("chrome.exe","(12) 标题")==0 &&
               DockAlerts.Count("WeChat.exe","微信")==0,"Chat counter scope");
        alerts=new DockAlerts();
        alerts.Record(group.Id,b.Handle,user);
        alerts.Update([],0);
        Assert(Marked(),"Hidden client flash");
        alerts.Update([],b.Handle);
        Assert(!Marked(),"Hidden client activation");
        using var popup=new DockPreview();
        var work=new Rectangle(-14000,-13000,1920,1080);
        var area=new Rectangle(-12170,-12100,70,80);
        string? selected=null;
        popup.Selected+=window=>selected=window.Id;
        var single=new RunningApps.Group("one",path,"单窗口","");
        single.Windows.Add(group.Windows[0]);
        var center=new Rectangle(work.Left+920,area.Y,80,area.Height);
        popup.Present("secondary",single,work,center,1);
        var small=popup.TestImage;
        var smallFrame=popup.Bounds;
        Assert(popup.ThumbnailCount==1 && Math.Abs(small.Width-2*small.Height)<=1,"Single landscape follows aspect");
        a.Size=new Size(1680,840);
        popup.TestRefresh();
        var large=popup.TestImage;
        Assert(large.Width>small.Width && large.Height>small.Height && popup.Width>smallFrame.Width &&
            popup.Height>smallFrame.Height && popup.Bottom==smallFrame.Bottom,"Same aspect, larger source resizes frame live");
        Assert(Math.Abs(popup.Left+popup.Width/2-center.Left-center.Width/2)<=1,"Anchor stays centered");
        a.Size=new Size(3440,960);
        popup.TestRefresh();
        var ultra=popup.TestImage;
        Assert(ultra.Width>large.Width && ultra.Height<large.Height && ultra.Width<=410 &&
            Math.Abs(ultra.Width*960.0/3440-ultra.Height)<1 && work.Contains(popup.Bounds),"Ultrawide aspect with bounded footprint");
        a.Size=new Size(300,280);
        popup.TestRefresh();
        Assert(popup.TestImage.Width<small.Width && popup.TestImage.Height>small.Height &&
            popup.Width>=150 && popup.Bottom==smallFrame.Bottom,"Small tool shrinks with readable title");
        popup.Dismiss();
        single.Windows[0]=group.Windows[1];
        popup.Present("secondary",single,work,area,1);
        var tall=popup.TestImage;
        report("Single preview sizes "+small+" "+large+" "+tall);
        Assert(tall.Width<tall.Height && popup.Width<smallFrame.Width && popup.Height>smallFrame.Height &&
            work.Contains(popup.Bounds),"Portrait changes outer bounds, right edge remains visible");
        b.Size=new Size(330,990);
        popup.TestRefresh();
        Assert(popup.TestImage.Height>tall.Height && popup.Width>=150 && work.Contains(popup.Bounds),
            "Very tall window uses available vertical space");
        b.Size=new Size(350,650);
        popup.Dismiss();
        popup.Present("secondary",single,work,new Rectangle(work.Left,work.Top+230,70,80),2);
        Assert(work.Contains(popup.Bounds) && popup.Bottom<work.Top+230,"Single high DPI with little room");
        popup.TestClick(0);
        Assert(selected=="second" && !popup.Visible && popup.ThumbnailCount==0,"Single preview click and cleanup");
        selected=null;
        a.Size=new Size(840,420);
        popup.Present("secondary",group,work,area,1.5);
        Assert(popup.ThumbnailCount==2,"DWM landscape and portrait");
        Assert(popup.Bottom<area.Top && work.Contains(popup.Bounds),"Scaled edge on negative monitor");
        Assert(fg==DockAlerts.GetForegroundWindow(),"Hover does not activate");
        popup.TestClick(1);
        Assert(selected=="second" && !popup.Visible && popup.ThumbnailCount==0,"Select second and release thumbnails");
        popup.Present("secondary",group,work,area,3);
        Assert(popup.ThumbnailCount==2,"High DPI layout");
        popup.Dismiss();
        group.Windows.AddRange(group.Windows.ToArray());
        group.Windows.AddRange(group.Windows.Take(2).ToArray());
        group.Windows.Add(group.Windows[0]);
        popup.Present("secondary",group,work,area,1);
        Assert(popup.ThumbnailCount==4,"Four previews per page");
        var firstBounds=popup.Bounds;
        popup.TestTurn();
        Assert(popup.ThumbnailCount==3 && popup.Bounds==firstBounds,"Stable last preview page");
        popup.Sync(null);
        Assert(!popup.Visible && popup.ThumbnailCount==0,"Closed preview cleanup");
    }
    internal static async partial void Start(TrayApp app)
    {
        string dir=Path.GetFullPath("out");
        Directory.CreateDirectory(dir);
        string log=Path.Combine(dir,"checks.log");
        File.WriteAllText(log,"");
        void Report(string value)=>File.AppendAllText(log,value+"\n");
        async Task<string> Run(string js)=>await app.Web!.ExecuteScriptAsync(js);
        async Task Test(string name,string js)
        {
            string result=await Run("(()=>{try{"+js+"}catch(e){return e.stack}})()");
            Report(name+" "+result);
            if(result!="true")throw new InvalidOperationException(name+" "+result);
        }
        async Task Capture(string name)
        {
            await Task.Delay(850);
            using var stream=File.Create(Path.Combine(dir,name+".png"));
            await app.Web!.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,stream);
        }
        async Task Preview(string name)
        {
            await Task.Delay(450);
            using var stream=File.Create(Path.Combine(dir,name+".jpg"));
            await app.Web!.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Jpeg,stream);
        }
        async Task Pointer(string type, string selector, int index,double dx=0,double dy=0)
        {
            double[] pt = JsonSerializer.Deserialize<double[]>(await Run($"(()=>{{let p=$$('{selector}')[{index}].getBoundingClientRect();return [p.left+p.width/2,p.top+p.height/2]}})()"))!;
            var payload = new { type, x=pt[0]+dx, y=pt[1]+dy, button="left", buttons=type=="mouseReleased"?0:1, clickCount=1 };
            await app.Web!.CallDevToolsProtocolMethodAsync("Input.dispatchMouseEvent", JsonSerializer.Serialize(payload));
            await Task.Delay(110);
        }
        try
        {
            if(Environment.GetCommandLineArgs().Contains("--demo") && app.window!=null)
            {
                app.window.ClientSize=new Size(1280,720);
                await Run("main.hidden=true;document.querySelector('#toast').style.display='none';");
                await Task.Delay(800);
                using var movie=File.Create(Path.Combine(dir,"scenes.mjpg"));
                foreach(string key in new[]{"night","orbit","highway","koi","aurora","drift","abyss","jade","rain","silk","dune","lake"})
                {
                    await Run($"showWall('{key}');pauseWorld(true);world.t=1;");
                    await Task.Delay(590);
                    for(int i=0;i<60;i++)
                    {
                        await Run("(()=>{const step="+i+@"/24, a=step*Math.PI*.8, m=world;
                         m.t=step+1; m.x=-.82*Math.cos(a); m.y=.62*Math.sin(a);
                         m.age=step<1.125?12:step-1.125;m.cx=.59;m.cy=.61;
                         m.draw(m);m.sail?.(m)})()");
                        using var frame=new MemoryStream();
                        await app.Web!.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Jpeg,frame);
                        frame.WriteTo(movie);
                    }
                    Report("Demo "+key);
                }
                return;
            }
            for(int i=0;i<55;i++)
            {
                if(await Run("loaded && entries.length>0")=="true")break;
                await Task.Delay(180);
            }
            Report(await Run("[innerWidth,innerHeight,devicePixelRatio,entries.length,entries.filter(a=>a.icon).length,entries.filter(a=>a.kind==='folder').length]"));
            CheckAssignments(Report);
            // Replace private names only in the in-memory check session before capturing preview images.
            await Run("""
                (()=>{let i=0,j=0;
                const folders=['灵感收藏','工作文档','视频素材','旅行相册','音乐','个人项目','设计参考','学习资料','图像素材','收件箱'];
                entries.forEach(a=>{if(a.kind==='folder')a.name=folders[i++]||'资料 '+i;if(a.kind==='file')a.name='文档 '+(++j)+'.'+a.ext});
                refreshView()})()
                """);
            if(Multi){await CheckScreens(app,Report);return;}
            if(Environment.GetCommandLineArgs().Contains("--test-controls"))
            {
                var tray=app.TestTray;
                tray.Prepare();tray.PerformLayout();tray.Size=tray.GetPreferredSize(Size.Empty);
                using(var screenshot=new Bitmap(tray.Width,tray.Height))
                {
                    tray.DrawToBitmap(screenshot,new Rectangle(Point.Empty,screenshot.Size));
                    screenshot.Save(Path.Combine(dir,"tray.png"));
                }
                Report("Tray buttons "+tray.Items.Count+" "+tray.Size);
                async Task Click(string selector,int index=0)
                {
                    await Pointer("mousePressed",selector,index);
                    await Pointer("mouseReleased",selector,index);
                }
                await Run("desktopMenu({clientX:620,clientY:235})");
                await Preview("desktop-popup");
                await Test("License reachable from menu", """
                  $$('#menu button').find(b=>b.textContent==='关于与许可').click();
                  return $('.aboutBrand span').textContent==='v'+appVersion && $('.aboutContact').textContent.includes('13168875316')
                    && $('.aboutContact').textContent.includes('机智V博士') && $('.aboutSummary').textContent.includes('书面授权');
                  """);
                await Preview("about");
                await Test("Full terms and settings entry", """
                  $('.aboutTerms summary').click();
                  const valid=$('.aboutTerms').open && $('.aboutTerms div').textContent===appLicense && appLicense.includes('商业使用');
                  closePanel();settings();$$('.actions button').find(b=>b.textContent==='关于与许可').click();
                  const ok=valid && !!$('.aboutTerms');closePanel();return ok;
                  """);
                await Run("menu.hidden=true;layoutMenu({clientX:innerWidth-3,clientY:innerHeight-4})");
                await Test("Menu in viewport","const r=menu.getBoundingClientRect();return r.bottom<innerHeight&&r.right<innerWidth&&!!$('#menu .marked')");
                await Run("menu.hidden=true;groupEditor(null,[],true)");
                await Preview("dialog");
                await Run("closePanel();gallery()");
                await Task.Delay(500);
                await Test("Both playback selectors","return $$('.choiceButton').length===2&&$$('.playback select').every(s=>s.hidden)");
                await Click("[data-field=interval]");
                await Preview("interval-picker");
                await Test("Interval picker opens up","return !choiceList.hidden&&choiceList.dataset.side==='above'&&$$('.choiceOption').length===8&&!!$('.choiceOption[aria-selected=true]')");
                await Click(".choiceOption",2);
                await Task.Delay(350);
                await Test("Interval committed","return cfg.interval===30&&choiceList.hidden&&$('[data-field=interval]').textContent.includes('30 秒')");
                await Click("[data-field=scope]");
                await Test("Keyboard navigation","""
                  const key=k=>choiceList.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true}));
                  key('Home');key('ArrowDown');key('Enter');
                  return cfg.cycle==='all'&&choiceList.hidden&&$('[data-field=scope]').textContent.includes('全部');
                  """);
                await Click("[data-field=scope]");
                await Test("Escape dismisses only picker","choiceList.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));return choiceList.hidden&&!shade.hidden");
                await Click("[data-field=scope]");
                await Click(".findWall input");
                await Test("Outside click closes picker","return choiceList.hidden&&!shade.hidden");
                await Run("closePanel();settings()");
                await Preview("preference-buttons");
                await Run("closePanel();gallery()");
                await app.Web!.CallDevToolsProtocolMethodAsync("Emulation.setDeviceMetricsOverride",JsonSerializer.Serialize(new{
                    width=800,height=550,deviceScaleFactor=1,mobile=false}));
                await Task.Delay(650);
                await Click("[data-field=scope]");
                await Preview("small-picker");
                await Test("Compact picker fits", """
                  const b=choiceList.getBoundingClientRect(),p=$('.playback').getBoundingClientRect();
                  return !choiceList.hidden&&b.left>=0&&b.right<innerWidth&&b.bottom<innerHeight&&b.top>=0&&p.bottom<=innerHeight;
                  """);
                await Run("closePanel()");
                await Test("No orphan list","return !openChoice&&choiceList.hidden");
                Report("Passed");return;
            }
            if(Environment.GetCommandLineArgs().Contains("--test-layout"))
            {
                async Task Mode(int width,int height,int taskbar=0)
                {
                    await app.Web!.CallDevToolsProtocolMethodAsync("Emulation.setDeviceMetricsOverride",JsonSerializer.Serialize(new{
                        width,height,deviceScaleFactor=1,mobile=false}));
                    await Run("receive({type:'work',left:0,top:0,right:0,bottom:"+taskbar+"})");
                    await Task.Delay(520);
                    Report("Work area "+await Run("JSON.stringify([innerWidth,innerHeight,workBox()])"));
                    await Test("Resolution applied","return space.viewport.w==="+width+" && space.viewport.h==="+(height-taskbar));
                }
                await Mode(3440,1440);
                await Run("""
                  (()=>{showBoard(true);cfg.groups.push({id:'gwide',name:'工作区',items:[]});save();openGroup(cfg.groups.at(-1));
                  space.board={x:145,y:175,w:844,h:1032};
                  space.windows.gwide={x:1270,y:862,w:710,h:285};
                  space.clock={x:1520,y:152,w:400,h:240};
                  space.calendar={x:2960,y:880,w:332,h:343};
                  space.volumes={x:2920,y:180,w:362,h:241};
                  refreshView();saveSpace()})()
                  """);
                await Task.Delay(450);
                await Run("window.wideSnapshot=JSON.stringify(snapshot());window.wideColumns=columns");
                const string fitTest="""
                  const r=workBox(),boxes=[board,clockBox,$('#calendar'),volumes,$('.work-window')].map(rectOf);
                  if(!boxes.every(b=>b.x>=0&&b.y>=r.top-1&&b.x+b.w<=r.w+1&&b.y+b.h<=r.bottom+1))return boxes;
                  if(boxes.some((a,i)=>boxes.slice(i+1).some(b=>Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)>1&&Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)>1)))return boxes;
                  return true;
                  """;
                await Mode(1920,1080,48);
                await Test("Full HD clear of bars and overlaps",fitTest);
                await Test("Resize panel and reflow icons","return space.board.w<600 && columns<wideColumns && columns>=2");
                await Preview("adapted");
                await Run("space.board.x+=26;refreshView();saveSpace();window.hdSnapshot=JSON.stringify(snapshot())");
                await Mode(3440,1440);
                await Test("Ultrawide restored","return wideSnapshot===JSON.stringify(snapshot())");
                await Mode(3840,2160);
                await Test("4K no overlap",fitTest);
                await Mode(1920,1080,48);
                await Test("Manual full HD restored","return hdSnapshot===JSON.stringify(snapshot())");
                await Test("Second full HD pass",fitTest);
                await Mode(3440,1440);
                await Test("No cumulative drift","return wideSnapshot===JSON.stringify(snapshot())");
                Report("Passed");return;
            }
            await Capture(app.desktop!=null?"wide":"preview");
            Report("Live world "+await Run("[world?.key,world?.gpu,world?.frames,systemPhotos.length]"));
            if(app.desktop!=null){
                var hwnd=app.desktop.Handle;
                Report("parent "+app.desktop.Parent+" attached "+DesktopWindow.IsChild(app.desktop.Parent,hwnd));
                Report("Ready screens "+app.SurfaceCount);
                for(int i=0;i<35 && app.SurfaceCount<Screen.AllScreens.Length;i++)await Task.Delay(100);
                if(app.SurfaceCount!=Screen.AllScreens.Length)throw new Exception("Missing screen");
                if(app.SurfaceCount>1)
                {
                    var secondary=app.ReadyViews()[1];
                    Report("Secondary "+await secondary.ExecuteScriptAsync("[innerWidth,innerHeight,entries.length]"));
                    Report("Primary sizes "+await Run("sizes()"));
                    Report("Secondary sizes "+await secondary.ExecuteScriptAsync("sizes()"));
                    await Test("Primary scale defaults","return sizes().icons===(innerWidth>=2400||innerHeight>=1350?80:100)");
                    await Run("showWall('orbit');settings();let rangeBar=$('#scale-bar');rangeBar.value=60;rangeBar.oninput();rangeBar.onchange();closePanel()");
                    await Task.Delay(620);
                    Report("Independent sizing "+await secondary.ExecuteScriptAsync("[sizes().bar,world.key,world.frames]"));
                    await Run("cfg.groups.push({id:'gtest',name:'示例',items:[entries[0].id]});save()");
                    await Task.Delay(350);
                    if(await secondary.ExecuteScriptAsync("cfg.groups.some(g=>g.id==='gtest')")!="true")throw new Exception("Missing category sync");
                    Report("Category sync true");
                    await secondary.ExecuteScriptAsync("openGroup(cfg.groups[0])");
                    await Test("Independent screen layout","return Object.keys(space.windows).length===0");
                }
                app.desktop.Update(false);
                Report("hidden");
                return;
            }
            CheckDock(app,Report);
            if(Environment.GetCommandLineArgs().Contains("--test-previews")){Report("Passed");return;}
            if(Environment.GetCommandLineArgs().Contains("--test-flash"))
                await CheckShellFlash(Report);
            await Test("Catalog", "return loaded && entries.length>0 && $$('.item').length>0 && $$('.dockitem').length>=4");
            await Test("Calendar","return $$('.calDays span').length===42 && !!$('.calDays .today')");
            async Task WaitFor(string js)
            {
                for(int i=0;i<40;i++){if(await Run(js)=="true")return;await Task.Delay(75);}
                throw new Exception("Timed out "+js);
            }
            Report("Ready local volumes "+DiskTree.Drives().Length);
            await WaitFor("$$('.node-drive').length===3");
            await Test("Compact startup", """
              const r=railItems.getBoundingClientRect(),items=$$('.railItem');
              const count=items.filter(b=>b.getBoundingClientRect().bottom<=r.bottom+.5).length;
              window.originalRail=rectOf(rail);
              return board.inert && !rail.hidden && count===4 && items.length>count && !!$('#computer').offsetWidth
                && items[0].dataset.id===cfg.pins.find(id=>map.get(id)?.kind==='app') && !railProgress.hidden;
              """);
            await Test("Dock system tools", """
              for(const size of [50,130,100]){
                space.bar=size;updateSizes();renderDock();
                const tools=$$('.dockitem').slice(-3);
                if(tools.map(n=>n.dataset.id).join()!=='desktop,controlPanel,trash'||!tools[1].querySelector('.panelGear')||
                   Math.abs(tools[1].offsetWidth-sizes().dockPx)>1||dock.getBoundingClientRect().right>main.clientWidth)return false;
              }
              delete space.bar;return true;
              """);
            await Task.Delay(400);
            const string gear=".dockitem[data-id=controlPanel]";
            await Pointer("mouseMoved",gear,0);
            await Preview("panel-gear");
            await Pointer("mousePressed",gear,0);
            await Pointer("mouseReleased",gear,0);
            if(LastOpen!="controlPanel" || !File.Exists(Path.Combine(Environment.SystemDirectory,"control.exe")))
                throw new Exception("Control Panel command failed");
            await Test("Control Panel context menu", """
              $('.dockitem[data-id=controlPanel]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true}));
              const buttons=$$('#menu button');
              buttons[1].click();const ok=$('#panelName').textContent==='偏好设置';closePanel();
              return ok&&buttons[2].textContent==='组件管理';
              """);
            await Pointer("mousePressed",".railEdge.topEdge",0);
            await Pointer("mouseMoved",".railEdge.topEdge",0,0,-85);
            await Pointer("mouseReleased",".railEdge.topEdge",0);
            await Test("Stretch rail upwards", """
              const r=rectOf(rail);
              return r.h>originalRail.h+70&&Math.abs(r.y+r.h-originalRail.y-originalRail.h)<1&&railRows>=5;
              """);
            await Pointer("mousePressed",".railEdge.bottomEdge",0);
            await Pointer("mouseMoved",".railEdge.bottomEdge",0,0,80);
            await Pointer("mouseReleased",".railEdge.bottomEdge",0);
            await Test("Stretch rail downwards", """
              const r=rectOf(rail);window.tallRail=r;
              return r.h>originalRail.h+135&&Math.abs(space.rail.h-r.h)<1&&r.y+r.h<=workBox().bottom+1&&railRows>=6;
              """);
            async Task WheelRail(int deltaY)
            {
                double[] pt=JsonSerializer.Deserialize<double[]>(await Run("(()=>{const r=railItems.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()"))!;
                await app.Web!.CallDevToolsProtocolMethodAsync("Input.dispatchMouseEvent",JsonSerializer.Serialize(new{
                    type="mouseWheel",x=pt[0],y=pt[1],deltaX=0,deltaY}));
                await Task.Delay(450);
            }
            await WheelRail(120);
            await Test("Rail wheel down", """
              const r=railItems.getBoundingClientRect();
              return Math.abs(railItems.scrollTop-railStep)<1.5 && document.elementFromPoint(r.x+r.width/2,r.y+railStep/2)
                .closest('.railItem')===railItems.children[1] && !space.boardOpen && !dockOffset;
              """);
            await Pointer("mouseMoved",".railEdge.bottomEdge",0);
            await Preview("tall-rail");
            await WheelRail(-120);
            await Test("Rail wheel back","return railItems.scrollTop===0");
            if(Environment.GetCommandLineArgs().Contains("--test-rail")){Report("Passed");return;}
            await Run("window.diskBefore=rectOf(volumes);window.calBefore=rectOf($('#calendar'))");
            async Task Stretch(string selector,double dx)
            {
                await Pointer("mousePressed",selector,0);
                await Pointer("mouseMoved",selector,0,dx);
                await Pointer("mouseReleased",selector,0);
            }
            await Stretch("#volumes .leftEdge",-150);
            await Stretch("#calendar .leftEdge",-55);
            await Test("Widen from left without shifting the opposite edge", """
              return [[volumes,diskBefore],[$('#calendar'),calBefore]].every(([node,before])=>{
                const r=rectOf(node);
                return r.w>before.w+45 && Math.abs(r.x+r.w-before.x-before.w)<1 && Math.abs(r.h-before.h)<1;
              });
              """);
            await Stretch("#volumes .rightEdge",12);
            await Stretch("#calendar .rightEdge",30);
            await Test("Widen from right and restore", """
              const snapshotBefore=snapshot();
              restoreGeometry(snapshotBefore);refreshView();renderCalendar(true);
              const v=rectOf(volumes),c=rectOf($('#calendar'));
              return v.w>diskBefore.w+158 && c.w>calBefore.w+80 && Math.abs(v.x-diskBefore.x+150)<1
                && Math.abs(c.x-calBefore.x+55)<1 && Math.abs(v.w-space.volumes.w)<1 && Math.abs(c.w-space.calendar.w)<1;
              """);
            await Run("$('.node-drive .diskTarget').click()");
            await WaitFor("$$('.node-folder').length===3");
            await Run("$$('.node-folder .diskTarget').find(b=>b.title==='工作资料').click()");
            await WaitFor("$$('.node-folder .node-folder').length===2");
            await Run("$$('.node-folder .diskTarget').find(b=>b.title==='创意设计').click()");
            await WaitFor("!!$('.node-file')");
            await Test("Nested folders","return $('.node-file').textContent.includes('灵感清单') && $$('.branch').length===3 && $$('.branchSearch').length===1");
            await Pointer("mouseMoved","#volumes .leftEdge",0);
            await Preview("folders");
            await Run("$('.branchSearch input').value='灵感';$('.branchSearch input').oninput()");
            await WaitFor("!!$('.diskResults .node-file')");
            await Test("Drive-wide search finds nested file","return $('.diskResults .drivePath').textContent.includes('工作资料\\\\创意设计') && $$('.branchSearch').length===1");
            await Preview("drive-search");
            await Run("$('.branchSearch input').value='旅行笔记';$('.branchSearch input').oninput()");
            await WaitFor("$$('.diskResults .node-file').length===60 && !!$('.diskResults button.diskHint')");
            await Run("$('.diskResults button.diskHint').click();diskList.scrollTop=0");
            await WaitFor("$$('.diskResults .node-file').length===63");
            await Test("Drive search next page", """
              const names=$$('.diskResults .diskTarget').map(b=>b.title);
              return new Set(names).size===63 && !$('.diskResults .diskHint') && diskList.scrollHeight>diskList.clientHeight*3;
              """);
            double[] thumb=JsonSerializer.Deserialize<double[]>(await Run("[diskList.offsetWidth/2-6,18-diskList.offsetHeight/2]"))!;
            await Pointer("mouseMoved","#diskList",0,thumb[0],thumb[1]);
            await Preview("disk-scroll");
            await Pointer("mousePressed","#diskList",0,thumb[0],thumb[1]);
            await Pointer("mouseMoved","#diskList",0,thumb[0],thumb[1]+100);
            await Pointer("mouseReleased","#diskList",0,thumb[0],thumb[1]+100);
            await Test("Scroll thumb drag keeps search in reach", """
              const box=diskList.getBoundingClientRect(),find=$('.branchSearch').getBoundingClientRect();
              return diskList.scrollTop>100 && find.top>=box.top && find.bottom<box.bottom;
              """);
            await Run("$('.branchSearch input').value='素材';$('.branchSearch input').oninput()");
            await WaitFor("$$('.diskResults .node-folder').length===1");
            await Test("Drive folder filter","return $('.diskResults .node-folder').textContent.includes('素材库') && !$('.diskResults .node-file')");
            await Test("Clear restores expanded tree","$('.branchSearch button').click();return !!$('.node-file').offsetWidth && $$('.branch').length===3");
            await Test("Collapse releases rows","$('.node-drive .diskTarget').click();return !$('.branch') && diskNodes.size===4");
            await Run("delete space.calendar;delete space.volumes;volumes.removeAttribute('style');$('#calendar').removeAttribute('style');refreshView()");
            if(Environment.GetCommandLineArgs().Contains("--test-widgets")){Report("Passed");return;}
            await Run("$('#windows').click()");
            await Preview("widgets");
            await Test("Widget panel", """
              const d=$('.widgetOption[data-key=noDrives]'),c=$('.widgetOption[data-key=noClock]');
              d.click();c.click();
              const ok=volumes.hidden&&$('#clock').hidden&&!!$('#computer').offsetWidth;
              d.click();c.click();closePanel();return ok&&!volumes.hidden&&!$('#clock').hidden;
              """);
            await Test("Computer in focus mode","setQuiet(true);const ok=!!$('#computer').offsetWidth;$('#computer').click();setQuiet(false);return ok");
            await Task.Delay(150);
            if(LastOpen!="computer")throw new Exception("Computer launch failed");
            await Test("Clock style menu", """
              clockBox.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,clientX:950,clientY:200}));
              const item=$$('#menu button').find(b=>b.textContent.includes('圆形表盘'));
              item.click();return clockBox.classList.contains('analog')&&!menu.contains(document.activeElement);
              """);
            await Task.Delay(365);
            await Test("Clock dial", """
              window.firstDiameter=clockBox.offsetWidth;
              const b=clockBox.getBoundingClientRect(),v=volumes.getBoundingClientRect();
              const edge=document.elementFromPoint(b.x+b.width*.97,b.y+b.height*.67);
              return edge.id==='dialEdge'&&b.bottom<v.top&&Math.abs(clockBox.offsetHeight-firstDiameter)<2&&$('#hourHand').hasAttribute('transform')&&$('#dialDate').textContent==new Date().getDate();
              """);
            await Pointer("mouseMoved","#clock .clockGrip.se",0);
            await Preview("clock-edge");
            await Pointer("mousePressed","#clock .clockGrip.se",0);
            await Pointer("mouseMoved","#clock .clockGrip.se",0,39,39);
            await Pointer("mouseReleased","#clock .clockGrip.se",0);
            await Test("Clock resize","return clockBox.offsetWidth>firstDiameter+22 && space.dialScale>1 && space.clock.w>firstDiameter");
            await Pointer("mouseMoved","#computer",0);
            await Preview("round-clock");
            await Run("changeClock('digital')");
            await Task.Delay(350);
            await Test("Digital style restored","return !analogClock() && !!$('time').offsetHeight && !space.digitalScale");
            await Pointer("mousePressed","#clock .clockGrip.e",0);
            await Pointer("mouseMoved","#clock .clockGrip.e",0,39,0);
            await Pointer("mouseReleased","#clock .clockGrip.e",0);
            await Test("Resize digital separately","return space.digitalScale>1 && space.dialScale>1");
            await Run("changeClock('analog')");
            await Task.Delay(320);
            await Test("Clock retains style size","return clockBox.offsetWidth>firstDiameter+22");
            await Run("delete space.clock;delete space.clockStyle;delete space.digitalScale;delete space.dialScale;clockBox.removeAttribute('style');syncClock();");
            async Task ClickLaunch()
            {
                await Pointer("mousePressed",".dockitem",0);
                await Pointer("mouseReleased",".dockitem",0);
                await Task.Delay(370);
            }
            await ClickLaunch();
            await Test("Launch expands","return space.boardOpen && !board.inert && rail.hidden");
            await ClickLaunch();
            await Test("Launch folds","return !space.boardOpen && board.inert && !rail.hidden && Math.abs(rectOf(rail).h-tallRail.h)<1");
            await ClickLaunch();
            await Test("Launch reopens","return space.boardOpen && !board.inert && rail.hidden");
            await Pointer("mouseMoved","#board .corner.ne",0,15,-15);
            await Preview("resize");
            await Pointer("mousePressed","#board .corner.ne",0,15,-15);
            await Pointer("mouseMoved","#board .corner.ne",0,126,-66);
            await Pointer("mouseReleased","#board .corner.ne",0,15,-15);
            await Test("Top corner resize","return space.board?.w>590 && space.board.h>580 && space.board.y<140");
            await Pointer("mousePressed","#board .corner.se",0,15,15);
            await Pointer("mouseMoved","#board .corner.se",0,32,94);
            await Pointer("mouseReleased","#board .corner.se",0,15,15);
            await Test("Bottom corner resize","return space.board?.h>660 && columns>=6");
            await Run("resetBoard();groupEditor(null,[],true);$('#groupName').value='AI 工具';$('.primary').click()");
            await Task.Delay(480);
            await Test("Independent window","return !!$('.work-window') && cfg.category==='all'");
            await Pointer("mousePressed",".wnHead",0);
            await Pointer("mouseMoved",".wnHead",0,53,110);
            await Pointer("mouseReleased",".wnHead",0);
            await Test("Move window","return Object.values(space.windows)[0].y>400");
            await Pointer("mousePressed","#grid .item",6);
            await Pointer("mouseMoved",".miniGrid",0);
            await Test("Window insertion marker","return !!$('.insertBar') && !$('.insertBar').hidden");
            await Pointer("mouseReleased",".miniGrid",0);
            await Test("Add to independent window","return cfg.groups[0].items.length===1 && $$('.miniGrid .item').length===1");
            await Task.Delay(450);
            await Pointer("mousePressed","#grid .item",2);
            await Pointer("mouseMoved","#dock .dockitem",3,-14);
            await Test("Dock insertion marker","return !!$('#dock.drop') && !$('.insertBar').hidden");
            await Preview("dock");
            await Capture("drag-dock");
            await Pointer("mouseReleased","#dock .dockitem",3,-14);
            await Test("Pin at indicated position","return cfg.pins[2]===$$('#grid .item')[2].dataset.id");
            await Run("cfg.pins.splice(2,1);removeGroup(cfg.groups[0]);$('.danger').click();renderDock()");
            await Task.Delay(400);
            await Pointer("mousePressed",".dockitem",1);
            await Pointer("mouseMoved",".dockitem",2);
            await Pointer("mouseReleased",".dockitem",2);
            await Test("Slide and release", $"return $$('.dockitem')[2].dataset.id==='{LastOpen}'");
            await Test("Running apps merge", """
              const app={id:'w123',matches:[cfg.pins[0]],name:'示例',kind:'app',windows:[{id:'123',title:'甲'},{id:'456',title:'乙'}]};
              const before=$$('.dockitem').length;
              acceptRunning([app,{...app,id:'w456',matches:[]}]);
              return $$('.dockitem').length===before+1&&$$('.running.multi').length===2;
              """);
            await Test("Badge and running dots", """
              receive({type:'alerts',ids:['w123','w456']});
              const b=$('.running'),dot=b.querySelector('.alertDot');
              return $$('.running.multi .alertDot').length===2&&dot.offsetWidth>=8&&getComputedStyle(b,'::before').height!=='0px';
              """);
            await Pointer("mouseMoved",".running",0);
            await Task.Delay(355);
            await Test("Hover preview requested","return hot?.group?.id==='w123' && hot.classList.contains('peekTarget') && peekSent && getComputedStyle(hot,'::after').display==='none'");
            if(LastPreview!="w123")throw new Exception("Unknown preview request");
            await Test("Title refresh keeps hover", """
              const first=hot;
              acceptRunning(running.map(a=>({...a,windows:a.windows.map(w=>({...w,title:'测试标题'}))})));
              return first===hot&&hot.group.windows[0].title==='测试标题'&&hot.isConnected;
              """);
            await Preview("alerts");
            await Test("Alert context action", """
              hot.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,clientX:440,clientY:705}));
              const ok=!peekSent&&!menu.hidden&&menu.innerText.includes('清除提醒')&&menu.innerText.includes('测试标题');
              menu.hidden=true;clearDock();return ok;
              """);
            await Test("Privacy toggles", """
              cfg.dockPreview=false;cfg.dockAlerts=false;refreshAlerts();
              const b=$('.running');queuePeek(b);
              const ok=!$('.alertDot')&&!b.classList.contains('peekTarget');
              cfg.dockPreview=cfg.dockAlerts=true;refreshAlerts();
              receive({type:'alerts',ids:[]});return ok&&!$('.alertDot')&&!!$('.running.multi');
              """);
            await Test("Closed apps disappear","acceptRunning([]);return !$('.running')&&!$('.dockitem[data-id=w456]')");
            var active = await Task.Run(()=>RunningApps.Collect(null, Catalog.Read([],null)));
            Report("Live window groups "+active.View().Length);
            await Pointer("mousePressed",".item",0);
            await Pointer("mouseMoved",".item",2);
            await Test("Blue bar","return !!$('.insertBar') && !$('.insertBar').hidden");
            await Preview("sort");
            await Capture("drag-grid");
            await Pointer("mouseReleased",".item",2);
            await Test("Drag to sort","return cfg.sort==='manual' && cfg.order.length===entries.length");
            await Test("Search","query.value=entries[0].name;query.oninput();return results.some(a=>a.id===entries[0].id)");
            await Test("Categories","choose('app');return results.length>0 && results.every(a=>a.kind==='app')");
            await Test("Grouping","groupEditor(null,[results[0].id]);$('#groupName').value='示例分类';$('.primary').click();return results.length===1&&activeGroup().name==='示例分类'");
            await Test("Size", "itemMenu({clientX:100,clientY:100},results[0]);$('#menu .segment button:last-child').click();return cfg.sizes[results[0].id]===2");
            await Test("Pin","pin([results[0].id],false);pin([results[0].id],true);return cfg.pins.at(-1)===results[0].id");
            await Test("Slide","let b=$$('.dockitem')[2].getBoundingClientRect();hoverDock({clientX:b.left+5,clientY:b.top+10});return hot.dataset.id===$$('.dockitem')[2].dataset.id");
            await Test("Restore","clearDock();removeGroup(activeGroup());$('.danger').click();return cfg.category==='all' && !cfg.groups.length");
            await Run("$('#toast').hidden=true;gallery()");
            await Test("Wallpaper controls","return $$('.effectSlider .lightRail').length===2 && $$('.wallCard').length===builtins.length+systemPhotos.length");
            await Capture("gallery");
            await Preview("library");
            Report("Gallery "+await Run("[$$('.choice').length,$$('.thumb img').length,$('#choices').clientHeight]"));
            await Run("libraryTab='local';gallery()");
            await Capture("local");
            await Preview("local");
            Report("System covers "+await Run("posters.size"));
            await Run("closePanel();settings()");
            await Test("Fine rails","return $$('.lightRail').length===6 && getComputedStyle($('.lightRail'),'::after').height==='2px' && $('#scale-bar').offsetHeight===28");
            await Pointer("mousePressed","#scale-bar",0,-48);
            await Pointer("mouseMoved","#scale-bar",0,-70);
            await Pointer("mouseReleased","#scale-bar",0,-70);
            await Test("Drag bar slider","return space.bar>=50 && space.bar<83 && $('#scale-bar').value==space.bar");
            await Test("Sizing", """
              const bar=$('#scale-bar'),icons=$('#scale-icons');
              $('.sizeHead button').click();
              const a=$('.dockitem').offsetHeight,b=$('.item .art').offsetHeight;
              bar.value=65;bar.oninput();icons.value=75;icons.oninput();
              return $('.dockitem').offsetHeight<a*.72 && $('.item .art').offsetHeight<b*.8;
              """);
            await Preview("sizes");
            await Test("Dock visible below settings","return article.getBoundingClientRect().bottom < dock.getBoundingClientRect().top");
            await Run("closePanel();libraryTab='all';input.x=.6;input.y=-.6");
            await Test("Restore controls","settings();const yes=Number($('#scale-bar').value)===65&&Number($('#scale-icons').value)===75;closePanel();return yes");
            foreach(string key in new[]{"lake","jade","night","orbit","highway","aurora","koi","drift","abyss","rain","silk","dune"}){
                await Run($"showWall('{key}');");
                await Preview("scene-"+key);
                Report(key+" "+await Run("[world?.key,world?.gpu||false,world?.frames,world?.t,world?.x]"));
            }
            await Run("showWall('orbit')");
            await Pointer("mousePressed","#clock",0);
            await Pointer("mouseReleased","#clock",0);
            Report("Pointer "+await Run("[world.age,world.cx,world.cy]"));
            await Run("cfg.paused=true;pauseMotion();window.still=world.frames");
            await Task.Delay(230);
            await Test("Stop rendering","return window.still===world.frames");
            await Run("cfg.paused=false;pauseMotion()");
            await Run("closePanel();showWall('night');choose('app')");
            await Capture("night");
            app.window!.ClientSize=new Size(1120,650);
            await Run("showWall('jade');choose('folder');settings()");
            await Capture("settings");
            await Run("closePanel();choose('all')");
            await Capture("compact");
            if(File.Exists(Path.Combine(dir,"sample.mp4")))
            {
                app.AddScenes(new[]{"sample.mp4","test.html","preview.png"}.Select(f=>Path.Combine(dir,f)));
                await Task.Delay(1700);
                Report("video info "+await Run("(()=>{const m=$('video');return m?[m.readyState,m.currentTime,m.duration,m.paused,m.error?.message]:[current(),$('#toast').textContent]})()"));
                await Test("Video","return $('video')?.currentTime>0");
                await Test("Pause","covered=true;pauseMotion();return $('video').paused");
                await Run("covered=false;pauseMotion();cfg.localOnly=true;nextWall(1)");
                await Task.Delay(450);
                await Test("HTML","return $('iframe').src.endsWith('test.html') && $('iframe').sandbox.contains('allow-scripts')");
                await Capture("web");
                await Run("nextWall(1)");
                await Task.Delay(800);
                await Test("Image","return $('#wall img')?.naturalWidth>0");
                await Run("libraryTab='local';gallery()");
                await Task.Delay(1500);
                await Preview("local-media");
                await Test("Local previews","return !!$('.thumb iframe') && playlist.filter(s=>s.kind!=='html').every(s=>posters.has(s.id))");
                await Run("closePanel()");
                await Run("cfg.interval=0.8;schedule()");
                await Task.Delay(1150);
                await Test("Carousel","cfg.interval=0;schedule();return current().kind==='video'");
                var example = Path.GetFullPath("示例壁纸/极光潮汐.html");
                if(File.Exists(example))
                {
                    app.window.ClientSize=new Size(1500,900);
                    app.AddScenes([example]);
                    await Capture("aurora");
                }
            }
            Report("Passed");
        }
        catch(Exception e){Report(e.ToString());}
        finally{app.ExitThread();}
    }
}
#endif
