using Microsoft.Web.WebView2.Core;
using System.Diagnostics;
using System.Text.Json;

namespace Qiyu;

internal static class Program
{
    public static readonly string Home = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "QiyuDesktop");
    internal static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    internal static readonly string Version = typeof(Program).Assembly.GetName().Version!.ToString(3);
    internal static readonly string License = ReadLicense();
    static string ReadLicense()
    {
        using var reader=new StreamReader(typeof(Program).Assembly.GetManifestResourceStream("Qiyu.License")!);
        return reader.ReadToEnd();
    }
    [STAThread]
    static void Main(string[] args)
    {
        bool preview = args.Contains("--preview");
#if DEBUG
        if (args.Contains("--check")) { Diagnostics.Check = true; preview = !args.Contains("--attached"); }
#endif
        using var single = new Mutex(true, @"Local\QiyuDesktop" + (preview ? ".preview" : "") + (Diagnostics.Check ? ".test" : ""), out bool first);
        if (!first)
        {
            MessageBox.Show("栖屿桌面已经在运行，可从任务栏托盘打开菜单。", "栖屿桌面");
            return;
        }
        ApplicationConfiguration.Initialize();
        Directory.CreateDirectory(Home);
        Application.ThreadException += (_, e) => Log(e.Exception);
        try { using var app = new TrayApp(preview); Application.Run(app); }
        catch (Exception e) { Log(e); if (!Diagnostics.Check) MessageBox.Show(e.Message, "栖屿桌面无法启动"); }
    }
    public static void Log(Exception e)
    {
        try
        {
            var file = Path.Combine(Home, "error.log");
            if (new FileInfo(file) is { Exists:true, Length: > 512000 }) File.Delete(file);
            File.AppendAllText(file, $"{DateTime.Now:s}  {e}\n");
        }
        catch { }
    }
}
internal static partial class Diagnostics
{
    internal static bool Check { get; set; }
    internal static partial void Start(TrayApp app);
#if !DEBUG
    internal static partial void Start(TrayApp app) {}
#endif
}

internal sealed class TrayApp : ApplicationContext
{
    readonly NotifyIcon tray;
    readonly ToolStripMenuItem visibility;
    readonly System.Windows.Forms.Timer watchdog = new() { Interval = 1000 };
    readonly System.Windows.Forms.Timer debounce = new() { Interval = 600 };
    readonly List<FileSystemWatcher> watchers = [];
    readonly Preferences preferences;
    internal readonly Form? window;
    CoreWebView2Environment? engine;
    sealed class Surface(string key, DesktopWindow? desk, Form? form)
    {
        internal readonly string Key=key;
        internal readonly DesktopWindow? Desk=desk;
        internal IWin32Window Owner => (IWin32Window?)form ?? Desk!;
        internal CoreWebView2Controller? Controller;
        internal CoreWebView2? Web=>Controller?.CoreWebView2;
        internal Resources? Files;
        internal readonly DiskTree Tree=new();
        internal bool Ready, Covered, Leader;
        internal void Post(object message)
        {
            if(Ready) Web?.PostWebMessageAsJson(JsonSerializer.Serialize(message,Program.Json));
        }
        internal void Close()
        {
            Ready=false;
            Tree.Dispose();
            Controller?.Close();
            Controller=null;
            if(Desk!=null && Desk.Handle!=0) Desk.DestroyHandle();
        }
    }
    readonly List<Surface> surfaces=[];
    Surface? Primary=>surfaces.FirstOrDefault();
    internal CoreWebView2? Web=>Primary?.Web;
    internal DesktopWindow? desktop=>Primary?.Desk;
    bool ready=>Primary?.Ready==true;
    bool rebuild;
    internal int SurfaceCount=>surfaces.Count(v=>v.Ready);
#if DEBUG
    internal CoreWebView2[] ReadyViews()=>surfaces.Where(v=>v.Ready).Select(v=>v.Web!).ToArray();
    internal bool Listening=>flashes.Listening;
    internal TrayMenu TestTray=>(TrayMenu)tray.ContextMenuStrip!;
#endif
    Catalog? catalog;
    RunningApps? running;
    DockAlerts alerts=new();
    readonly ShellFlashes flashes=new();
    string[] marks=[];
    DockPreview? peek;
    bool collecting;
    bool userVisible = true, loading, stopped, scanning, scanAgain, picking;
    int attempts;
    public TrayApp(bool preview)
    {
        preferences = Diagnostics.Check ? new() : Preferences.Load();
        if(!Diagnostics.Check)
        {
            flashes.Flash+=hwnd=>{
                if(stopped || catalog==null || !Enabled("dockAlerts"))return;
                alerts.Flash(hwnd,running,catalog);
                UpdateAlerts();
            };
            flashes.Activated+=()=>{
                if(marks.Length>0)UpdateAlerts();
            };
        }
        var menu = new TrayMenu();
        visibility = new ToolStripMenuItem("暂时隐藏栖屿", null, (_, _) => Toggle());
        visibility.Name="visibility";
        menu.Items.Add(visibility);
        menu.Items.Add("刷新桌面", null, (_, _) => Refresh(true)).Name="refresh";
        menu.Items.Add("打开桌面文件夹", null, (_, _) => OpenSystem("desktop")).Name="desktop";
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("下一张壁纸", null, (_, _) => Primary?.Post(new { type = "next" })).Name="next";
        menu.Items.Add("壁纸库", null, (_, _) => Panel("wall")).Name="wall";
        menu.Items.Add("偏好设置", null, (_, _) => Panel("settings")).Name="settings";
        menu.Items.Add("组件管理", null, (_, _) => Panel("widgets")).Name="widgets";
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("退出并恢复原桌面", null, (_, _) => ExitThread()).Name="exit";
        var icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath) ?? SystemIcons.Application;
        tray = new NotifyIcon { Text = "栖屿桌面" + (preview ? " · 预览" : ""), Icon = icon, ContextMenuStrip = menu, Visible = !Diagnostics.Check };
        tray.DoubleClick += (_, _) => Toggle();
        if (preview)
        {
            window = new Form { Text = "栖屿桌面 · 窗口预览", Icon = icon, StartPosition = FormStartPosition.CenterScreen,
                ClientSize = new Size(Math.Min(1500, Screen.PrimaryScreen!.WorkingArea.Width - 80),
                    Math.Min(900, Screen.PrimaryScreen!.WorkingArea.Height - 100)), MinimumSize = new Size(760, 520),
                BackColor = Color.FromArgb(36, 59, 97) };
            window.FormClosed += (_, _) => ExitThread();
            window.Resize += (_, _) => { if (Primary?.Controller != null && window.WindowState != FormWindowState.Minimized) Resize(Primary); };
            if (Diagnostics.Check) { window.StartPosition = FormStartPosition.Manual; window.Location = new Point(-12000, -12000); window.ShowInTaskbar = false; }
        }

        watchdog.Tick += (_, _) => Watch();
        debounce.Tick += (_, _) => { debounce.Stop(); Refresh(false); };
        foreach (string dir in Catalog.Roots)
        {
            var watcher = new FileSystemWatcher(dir) { NotifyFilter = NotifyFilters.FileName | NotifyFilters.DirectoryName | NotifyFilters.Attributes };
            watcher.Created += Changed; watcher.Deleted += Changed; watcher.Renamed += Changed; watcher.Changed += Changed;
            watcher.EnableRaisingEvents = true;
            watchers.Add(watcher);
        }
        Application.Idle += FirstIdle;
    }

    void FirstIdle(object? sender, EventArgs e)
    {
        Application.Idle -= FirstIdle;
        if (window != null)
        {
            if (!Diagnostics.Check) window.Show();
            else _ = window.Handle;
        }
        watchdog.Start();
        Refresh(false);
        Watch();
    }
    void Changed(object sender, FileSystemEventArgs e) => Interlocked.Exchange(ref dirty, 1);
    int dirty;
    void Watch()
    {
        if (stopped || loading) return;
        if (Interlocked.Exchange(ref dirty, 0) > 0) { debounce.Stop(); debounce.Start(); }
        nint parent = window==null ? DesktopWindow.Locate() : 0;
        if(window==null && parent==0)return;
        bool useAll=window==null;
#if DEBUG
        useAll|=Diagnostics.Check && Diagnostics.Multi;
#endif
        var screens=useAll?Screen.AllScreens.OrderByDescending(s=>s.Primary).ThenBy(s=>s.DeviceName).ToArray():[Screen.PrimaryScreen!];
        if(rebuild || surfaces.Count!=screens.Length || surfaces.Where((v,i)=>v.Key!=screens[i].DeviceName ||
            (v.Desk!=null && (!DesktopWindow.IsWindow(v.Desk.Handle) || parent!=v.Desk.Parent))).Any())
        {
            StartBrowser(parent,screens);
            return;
        }
        for(int i=0;i<surfaces.Count;i++)
        {
            var view=surfaces[i];
            if(view.Desk!=null && view.Desk.Update(view.Ready && userVisible,screens[i]))
            {if(peek?.ScreenKey==view.Key)peek.Dismiss();Resize(view);}
            bool hide=!userVisible || (!Diagnostics.Check && (view.Desk?.Covered()??window?.WindowState==FormWindowState.Minimized));
            if(hide!=view.Covered)
            {
                view.Covered=hide;
                if(hide && peek?.ScreenKey==view.Key)peek.Dismiss();
                view.Post(new {type="covered",value=hide,hidden=!userVisible});
            }
        }
        var leader=surfaces.FirstOrDefault(v=>!v.Covered)??Primary;
        foreach(var view in surfaces)
        {
            if(view.Leader==(view==leader))continue;
            view.Leader=view==leader;
            view.Post(new{type="leader",value=view.Leader});
        }
        if(ready && userVisible && !Diagnostics.Check) TrackWindows();
    }
    async void TrackWindows()
    {
        if(collecting || catalog == null || stopped) return;
        collecting = true;
        try
        {
            var prev = running;
            var snapshot = catalog;
            var next = await Task.Run(()=>RunningApps.Collect(prev,snapshot));
            if(stopped || !ready || snapshot!=catalog) return;
            running = next;
            if(next.Signature!=prev?.Signature)
            {
                if(peek?.GroupId is string group)peek.Sync(next.Find(group));
                Send(new { type="running", apps=next.View() });
            }
            UpdateAlerts();
        }
        catch(Exception e){Program.Log(e);}
        finally{collecting=false;}
    }


    bool Enabled(string key)=>preferences.Layout is not { ValueKind:JsonValueKind.Object } layout ||
        !layout.TryGetProperty(key,out var value) || value.ValueKind!=JsonValueKind.False;

    void UpdateAlerts()
    {
        if(stopped || catalog==null)return;
        string[] updated=[];
        if(Enabled("dockAlerts"))
        {
            alerts.Update(running?.Groups??[],DockAlerts.GetForegroundWindow());
            updated=alerts.Marks(catalog);
        }
        if(updated.SequenceEqual(marks))return;
        marks=updated;
        Send(new{type="alerts",ids=marks});
    }

    async Task ActivateWindow(Surface view,string id)
    {
        peek?.Dismiss();
        if(running==null || !await running.Activate(id))
        {
            if(!stopped)view.Post(new { type="toast", text="窗口已关闭或暂时无法切换，请查看 Windows 任务栏" });
        }
        else UpdateAlerts();
    }

    void PreviewWindow(Surface view,string id,JsonElement msg)
    {
        if(!userVisible || !Enabled("dockPreview") ||
            running?.Find(id) is not {} group || !group.Windows.Any(RunningApps.Available))return;
        var origin=view.Desk?.ScreenBounds.Location??window!.PointToScreen(Point.Empty);
        var work=view.Desk?.Work??Screen.FromControl(window!).WorkingArea;
        int X(string key)=>origin.X+msg.GetProperty(key).GetInt32();
        int Y(string key)=>origin.Y+msg.GetProperty(key).GetInt32();
        var anchor=Rectangle.FromLTRB(X("left"),Y("top"),X("right"),Y("bottom"));
        if(anchor.Width<=0 || anchor.Height<=0 || !anchor.Contains(Cursor.Position) ||
            !work.Contains(Cursor.Position))return;
        if(peek==null)
        {
            peek=new DockPreview();
            peek.Selected+=async win=>{
                if(stopped || !RunningApps.Available(win))return;
                var screen=surfaces.FirstOrDefault(s=>s.Desk?.ScreenBounds.Contains(Cursor.Position)==true)??Primary;
                if(screen!=null)await ActivateWindow(screen,win.Id);
            };
        }
        peek.Present(view.Key,group,work,anchor,msg.GetProperty("scale").GetDouble());
    }

    void ConnectWidgets(Screen[] screens)
    {
        string Side(Screen s)=>s.Primary?"主屏":
            s.Bounds.Right<=screens[0].Bounds.Left?"左屏":s.Bounds.Left>=screens[0].Bounds.Right?"右屏":
            s.Bounds.Bottom<=screens[0].Bounds.Top?"上屏":s.Bounds.Top>=screens[0].Bounds.Bottom?"下屏":"副屏";
        var list=screens.Select((s,i)=>{
            string name=Side(s);
            if(screens.Count(t=>Side(t)==name)>1)name+=" "+(i+1);
            return new WidgetLayout.Monitor(s.DeviceName,name);
        }).ToArray();
        bool migrate=preferences.Widgets.Owners.Count==0;
        preferences.Widgets.Connect(list,preferences);
        if(migrate && window==null)Save();
    }
    void PlaceWidget(string id,string target,JsonElement msg,object? drop=null)
    {
        var plan=preferences.Widgets;
        if(!plan.Assign(id,target,msg,preferences.Layout))return;
        Save();
        var widgets=plan.View();
        // Notify the old display before revealing the widget on the destination.
        foreach(var view in surfaces.OrderBy(v=>v.Key==target))
            view.Post(new{type="widgetPlan",widgets,id,drop=view.Key==target?drop:null});
    }
    async void StartBrowser(nint parent,Screen[] screens)
    {
        loading=true; rebuild=false;
        try
        {
            peek?.Dismiss();
            foreach(var old in surfaces)old.Close();
            surfaces.Clear();
            ConnectWidgets(screens);
            engine ??= await CoreWebView2Environment.CreateAsync(null, Path.Combine(Program.Home, Diagnostics.Check ? "CheckCache" : "WebView"));
            foreach(var screen in screens)
            {
                if(stopped)return;
                var view=new Surface(screen.DeviceName,window==null?new DesktopWindow():null,window);
                surfaces.Add(view);
                view.Leader=view==Primary;
                view.Desk?.Attach(parent,screen);
                var control=await engine.CreateCoreWebView2ControllerAsync(view.Owner.Handle);
                if(stopped){control.Close();return;}
                view.Controller=control;
                control.DefaultBackgroundColor=Color.FromArgb(38,68,108);
                control.AllowExternalDrop=false;
                Resize(view);
                var web=view.Web!;
                web.MemoryUsageTargetLevel=CoreWebView2MemoryUsageTargetLevel.Low;
                web.Settings.AreDevToolsEnabled=false;
                web.Settings.AreDefaultContextMenusEnabled=false;
                web.Settings.AreBrowserAcceleratorKeysEnabled=false;
                web.Settings.IsZoomControlEnabled=false;
                web.Settings.IsPinchZoomEnabled=false;
                web.Settings.IsStatusBarEnabled=false;
                web.Settings.AreHostObjectsAllowed=false;
                web.Settings.AreDefaultScriptDialogsEnabled=false;
                web.Settings.IsSwipeNavigationEnabled=false;
                web.IsMuted=true;
                view.Files=new Resources(web,preferences);
                view.Files.Install();
                web.WebMessageReceived+=Message;
                web.ProcessFailed+=(_,args)=>{
                    if(!stopped && args.ProcessFailedKind is CoreWebView2ProcessFailedKind.BrowserProcessExited or CoreWebView2ProcessFailedKind.RenderProcessExited)
                    {
                        rebuild=true;engine=null;
                    }
                };
                control.IsVisible=userVisible;
                web.Navigate(Resources.Page);
            }
            attempts=0;
        }
        catch(Exception e)
        {
            Program.Log(e); rebuild=true; engine=null;
            if(++attempts>=3 || Diagnostics.Check)
            {
                if(!Diagnostics.Check)MessageBox.Show("请检查 Microsoft Edge WebView2 运行时。\n"+e.Message,"无法加载桌面");
                ExitThread();
            }
        }
        finally{loading=false;}
    }

    void Resize(Surface view)
    {
        view.Controller!.Bounds=new Rectangle(Point.Empty,window?.ClientSize??view.Desk!.ScreenBounds.Size);
        view.Controller.NotifyParentWindowPositionChanged();
        Insets(view);
    }
    void Insets(Surface view)
    {
        if(view.Desk!=null)view.Post(WorkArea(view)!);
    }
    static object? WorkArea(Surface view)
    {
        if(view.Desk==null)return null;
        var s=view.Desk.ScreenBounds;var w=view.Desk.Work;
        return new{type="work",left=w.Left-s.Left,top=w.Top-s.Top,right=s.Right-w.Right,bottom=s.Bottom-w.Bottom};
    }

    internal void Send(object obj)
    {
        if(stopped)return;
        var json=JsonSerializer.Serialize(obj,Program.Json);
        foreach(var view in surfaces)if(view.Ready)view.Web?.PostWebMessageAsJson(json);
    }
    void Toggle()
    {
        peek?.Dismiss();
        userVisible=!userVisible;
        visibility.Text=userVisible?"暂时隐藏栖屿":"显示栖屿桌面";
        if(window!=null)window.Visible=userVisible;
        foreach(var view in surfaces)
        {
            if(view.Controller!=null)view.Controller.IsVisible=userVisible;
            view.Post(new{type="covered",value=!userVisible||view.Desk?.Covered()==true,hidden=!userVisible});
        }
        Watch();
    }
    void Panel(string which)
    {
        if(!userVisible)Toggle();
        (surfaces.FirstOrDefault(v=>v.Desk?.ScreenBounds.Contains(Cursor.Position)==true)??Primary)?.Post(new{type="panel",value=which});
    }
    void Save() { if (!Diagnostics.Check) preferences.Save(); }

    async void Refresh(bool force)
    {
        if (scanning) { scanAgain = true; return; }
        scanning = true;
        try
        {
            string[] paths = preferences.Extras.ToArray();
            Catalog? old = force ? null : catalog;
            var task = new TaskCompletionSource<Catalog>(TaskCreationOptions.RunContinuationsAsynchronously);
            Thread thread = new(() =>
            {
                try { task.SetResult(Catalog.Read(paths, old)); }
                catch (Exception e) { task.SetException(e); }
            }) { IsBackground = true, Name = "Desktop icons" };
            thread.SetApartmentState(ApartmentState.STA);
            thread.Start();
            catalog = await task.Task;
            Send(new { type = "items", entries = catalog.Entries });
            if(ready && !Diagnostics.Check) TrackWindows();
        }
        catch (Exception e) { Program.Log(e); Send(new { type = "toast", text = "读取桌面失败，请刷新重试" }); }
        finally { scanning = false; if (scanAgain && !stopped) { scanAgain = false; Refresh(force); } }
    }

    static void OpenSystem(string id)
    {
        if(id=="controlPanel")
        {
            Process.Start(Path.Combine(Environment.SystemDirectory,"control.exe"));
            return;
        }
        string target = id switch
        {
            "desktop" => Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),
            "trash" => "shell:RecycleBinFolder",
            "computer" => "shell:MyComputerFolder",
            _ => throw new ArgumentOutOfRangeException()
        };
        Process.Start("explorer.exe", "\"" + target + "\"");
    }

    async void Message(object? sender, CoreWebView2WebMessageReceivedEventArgs args)
    {
        var view=surfaces.FirstOrDefault(v=>v.Web==sender);
        if(stopped||args.Source!=Resources.Page||view==null)return;
        try
        {
            using var doc = JsonDocument.Parse(args.WebMessageAsJson);
            var msg = doc.RootElement;
            string? type = msg.GetProperty("type").GetString();
            string id = msg.TryGetProperty("id", out var prop) ? prop.GetString() ?? "" : "";
            switch (type)
            {
                case "ready":
                    view.Tree.Collapse("root");
                    view.Ready=true;
                    preferences.Screens.TryGetValue(view.Key,out var local);
                    view.Post(new{type="init",layout=preferences.Layout,space=local.ValueKind==JsonValueKind.Object?(JsonElement?)local:null,
                        playlist=view.Files!.Playlist(),covered=view.Covered,leader=view.Leader,preview=window!=null,screen=view.Key,
                        widgets=preferences.Widgets.View(),work=WorkArea(view),version=Program.Version,license=Program.License});
                    if(catalog!=null)view.Post(new{type="items",entries=catalog.Entries});
                    if(running!=null)view.Post(new{type="running",apps=running.View()});
                    else if(!Diagnostics.Check)TrackWindows();
                    view.Post(new{type="alerts",ids=marks});
                    view.Desk?.Update(userVisible);
                    if(Diagnostics.Check && view==Primary)Diagnostics.Start(this);
                    break;
                case "save":
                    var layout=msg.GetProperty("layout");
                    if(layout.ValueKind==JsonValueKind.Object && layout.GetRawText().Length<1024*1024)
                    {
                        preferences.Layout=layout.Clone();preferences.Widgets.Prune(layout);Save();
                        if(!Enabled("dockPreview"))peek?.Dismiss();
                        if(!Enabled("dockAlerts"))alerts=new DockAlerts();
                        if(!Diagnostics.Check)UpdateAlerts();
                        foreach(var other in surfaces)if(other!=view)other.Post(new{type="sync",layout});
                    }
                    break;
                case "space":
                    var space=msg.GetProperty("space");
                    if(space.ValueKind==JsonValueKind.Object && space.GetRawText().Length<128000)
                    {
                        preferences.Screens[view.Key]=space.Clone();
                        if(preferences.Widgets.Owner("clock")==view.Key)preferences.Widgets.RememberClock(space);
                        Save();
                    }
                    break;
                case "placeWidget":
                    PlaceWidget(id,msg.GetProperty("target").GetString()??"",msg);
                    break;
                case "cross":
                    var pt=Cursor.Position;
                    foreach(var other in surfaces)
                    {
                        if(other==view || other.Desk==null)continue;
                        var bounds=other.Desk.ScreenBounds;
                        if(id=="cancel" || !bounds.Contains(pt))other.Post(new{type="leaveDrag"});
                        else other.Post(new{type="cross",id,x=pt.X-bounds.Left,y=pt.Y-bounds.Top,ids=msg.GetProperty("ids")});
                    }
                    break;
                case "moveWidget":
                    var cursor=Cursor.Position;
                    var destination=surfaces.FirstOrDefault(v=>v!=view && v.Ready && v.Desk?.ScreenBounds.Contains(cursor)==true);
                    if(destination!=null && preferences.Widgets.Owner(id)==view.Key)
                    {
                        var area=destination.Desk!.ScreenBounds;
                        PlaceWidget(id,destination.Key,msg,new{x=cursor.X-area.Left,y=cursor.Y-area.Top,box=msg.GetProperty("box")});
                    }
                    break;
                case "diskList":
                    var rows=await view.Tree.Browse(id,msg.GetProperty("request").GetInt32(),
                        msg.GetProperty("term").GetString()??"",msg.GetProperty("offset").GetInt32(),view.Post);
                    if(rows!=null && !stopped && view.Ready)view.Post(rows);
                    break;
                case "diskClose":view.Tree.Collapse(id);break;
                case "diskShow":
                    if(!view.Tree.Reveal(id))view.Post(new{type="toast",text="请刷新磁盘列表后再试"});
                    break;
                case "open" or "locate" when !Diagnostics.Check:
                    if (id is "desktop" or "trash" or "computer" or "controlPanel") OpenSystem(id);
                    else catalog?.Launch(id, type == "locate");
                    break;
                case "activate" when !Diagnostics.Check:
                    await ActivateWindow(view,id);
                    break;
                case "previewWindow" when !Diagnostics.Check:
                    PreviewWindow(view,id,msg);
                    break;
                case "dismissPreview":
                    if(peek?.ScreenKey==view.Key)peek.Dismiss();
                    break;
                case "dismissAlert":
                    if(catalog!=null && catalog.Targets.TryGetValue(id,out var target))id=DockAlerts.AppId(target);
                    alerts.Dismiss(id);
                    UpdateAlerts();
                    break;
                case "pinRunning" when !Diagnostics.Check:
                    if(running?.PathToPin(id) is string exe && File.Exists(exe) && Path.GetExtension(exe).Equals(".exe",StringComparison.OrdinalIgnoreCase))
                    {
                        if (!preferences.Extras.Contains(exe, StringComparer.OrdinalIgnoreCase)) preferences.Extras.Add(exe);
                        Save();
                        view.Post(new { type="pinAdded", id=Catalog.Key(exe) });
                        Refresh(false);
                    }
                    break;
#if DEBUG
                case "previewWindow" when Diagnostics.Check:
                    Diagnostics.LastPreview=id;
                    break;
                case "open" when Diagnostics.Check:
                    Diagnostics.LastOpen = id;
                    break;
#endif
                case "refresh": Refresh(true); break;
                case "pick" when !Diagnostics.Check && !picking:
                    picking = true;
                    try { await Task.Yield(); Pick(id,view); }
                    finally { picking = false; }
                    break;
                case "removeScene":
                    preferences.Scenes.RemoveAll(p => Catalog.Key(p) == id);
                    Save(); foreach(var v in surfaces)v.Post(new { type="playlist", playlist=v.Files?.Playlist() }); break;
                case "removeExtra":
                    preferences.Extras.RemoveAll(p => Catalog.Key(p) == id);
                    Save(); Refresh(false); break;
                case "hide": Toggle(); break;
                case "exit": await Task.Yield(); ExitThread(); break;
                case "error": Program.Log(new Exception("UI: " + id)); break;
            }
        }
        catch (Exception e)
        {
            Program.Log(e);
            Send(new { type = "toast", text = "操作未完成，请确认文件、快捷方式或访问权限" });
        }
    }

    internal void AddScenes(IEnumerable<string> paths)
    {
        var chosen = paths.Where(p => Resources.Kind(p) != "").ToArray();
        if (chosen.Length == 0) { Send(new { type = "toast", text = "请选择支持的本地壁纸" }); return; }
        preferences.Scenes = preferences.Scenes.Concat(chosen).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        Save();
        foreach(var v in surfaces)v.Post(new { type="playlist", playlist=v.Files?.Playlist(), current=Catalog.Key(chosen[0]) });
    }
    void Pick(string kind,Surface view)
    {
        string[] paths;
        if (kind is "folder" or "wallFolder")
        {
            using var dialog = new FolderBrowserDialog { Description = kind=="wallFolder"?"导入所选文件夹中的图片、视频及受信任的 HTML 网页（不含子文件夹）":"添加文件夹到栖屿桌面", UseDescriptionForTitle = true };
            if (dialog.ShowDialog(view.Owner) != DialogResult.OK) {view.Post(new{type="spaceCancel"});return;}
            if(kind=="wallFolder")
            {
                var options = new EnumerationOptions { IgnoreInaccessible=true, AttributesToSkip=FileAttributes.Hidden|FileAttributes.ReparsePoint|FileAttributes.System };
                AddScenes(Directory.EnumerateFiles(dialog.SelectedPath,"*",options).Where(p=>Resources.Kind(p)!="").OrderBy(p=>p,StringComparer.CurrentCultureIgnoreCase));
                return;
            }
            paths = [dialog.SelectedPath];
        }
        else
        {
            using var dialog = new OpenFileDialog { Multiselect = true, DereferenceLinks = false, RestoreDirectory = true,
                Title = kind == "wall" ? "选择本地壁纸，可多选" : "添加文件或应用",
                Filter = kind == "wall" ? "所有壁纸|*.html;*.htm;*.png;*.jpg;*.jpeg;*.webp;*.avif;*.bmp;*.gif;*.mp4;*.m4v;*.webm;*.mov|网页|*.html;*.htm|图片|*.png;*.jpg;*.jpeg;*.webp;*.avif;*.bmp;*.gif|视频|*.mp4;*.m4v;*.webm;*.mov" : "文件或应用|*.*" };
            if (dialog.ShowDialog(view.Owner) != DialogResult.OK) {view.Post(new{type="spaceCancel"});return;}
            paths = dialog.FileNames;
        }
        if (kind == "wall") { AddScenes(paths); return; }
        preferences.Extras = preferences.Extras.Concat(paths).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        Save(); Refresh(false);
        view.Post(new { type = "added", ids = paths.Select(Catalog.Key) });
    }

    protected override void ExitThreadCore()
    {
        if (stopped) return;
        stopped = true;
        flashes.Dispose();
        peek?.Dispose();
        watchdog.Stop(); debounce.Stop();
        foreach (var watcher in watchers) watcher.Dispose();
        tray.Visible = false;
        tray.ContextMenuStrip?.Dispose();
        tray.Dispose();
        foreach(var view in surfaces)view.Close();
        window?.Dispose();
        base.ExitThreadCore();
    }
}
