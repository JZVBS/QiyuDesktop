using System.Runtime.InteropServices;
using System.Text;
using System.Diagnostics;

namespace Qiyu;

// The dock represents normal application windows, including minimized ones.
// Only the transient window list is held in memory. It is never part of desktop.json.
internal sealed class RunningApps
{
    delegate bool Callback(nint hwnd, nint data);
    [DllImport("user32.dll")] static extern bool EnumWindows(Callback callback, nint data);
    [DllImport("user32.dll")] static extern bool EnumChildWindows(nint hwnd, Callback callback, nint data);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(nint hwnd);
    [DllImport("user32.dll")] static extern bool IsIconic(nint hwnd);
    [DllImport("user32.dll")] static extern nint GetWindow(nint hwnd, uint cmd);
    [DllImport("user32.dll")] static extern int GetWindowLongW(nint hwnd, int idx);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetClassNameW(nint hwnd, StringBuilder text, int length);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetWindowTextW(nint hwnd, StringBuilder text, int length);
    [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(nint hwnd, out int pid);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(nint hwnd);
    [DllImport("user32.dll")] static extern bool ShowWindowAsync(nint hwnd, int command);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(nint hwnd, int key, out int value, int length);
    [DllImport("kernel32.dll")] static extern nint OpenProcess(uint access, bool inherit, int pid);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(nint handle);
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode)] static extern bool QueryFullProcessImageNameW(nint handle, int flags, StringBuilder path, ref int length);

    internal record Window(string Id, string Title, nint Handle, int Owner);
    internal sealed class Group(string id, string path, string name, string icon)
    {
        public string Id {get;} = id;
        public string Path {get;} = path;
        public string Name {get;} = name;
        public string Icon {get;} = icon;
        public List<Window> Windows {get;} = [];
    }
    static readonly HashSet<string> HiddenClasses = ["Progman","WorkerW","Shell_TrayWnd","Shell_SecondaryTrayWnd",
        "Windows.UI.Core.CoreWindow","MultitaskingViewFrame","XamlExplorerHostIslandWindow","TaskListThumbnailWnd"];
    readonly Dictionary<string,Group> groups = new();
    readonly Dictionary<string,string[]> links = new();
    public string Signature { get; private set; } = "";

    internal static string ImagePath(int pid)
    {
        nint process=OpenProcess(0x1000,false,pid); // PROCESS_QUERY_LIMITED_INFORMATION
        if(process==0)return "";
        try
        {
            int len=2048;
            var path=new StringBuilder(len);
            return QueryFullProcessImageNameW(process,0,path,ref len)?path.ToString():"";
        }
        finally{CloseHandle(process);}
    }
    static string Label(string path, string title)
    {
        var name=Path.GetFileNameWithoutExtension(path);
        if(string.IsNullOrEmpty(name)||name.Equals("ApplicationFrameHost",StringComparison.OrdinalIgnoreCase))return title;
        if(name.Equals("explorer",StringComparison.OrdinalIgnoreCase))return "文件资源管理器";
        if(name.Equals("SystemSettings",StringComparison.OrdinalIgnoreCase))return "设置";
        try
        {
            var display=FileVersionInfo.GetVersionInfo(path).FileDescription;
            if(!string.IsNullOrWhiteSpace(display)&&display.Length<=36)return display;
        }
        catch{}
        return name;
    }
    public static RunningApps Collect(RunningApps? last, Catalog catalog)
    {
        var next=new RunningApps();
        var live=new Dictionary<string,Group>();
        var images=new Dictionary<int,string>();
        var text=new StringBuilder(512);
        EnumWindows((hwnd,_)=>{
            if(!IsWindowVisible(hwnd))return true;
            int ex=GetWindowLongW(hwnd,-20);
            if((ex&0x08000080)!=0 || (GetWindow(hwnd,4)!=0 && (ex&0x40000)==0))return true;
            GetWindowThreadProcessId(hwnd,out int owner);
            if(owner==Environment.ProcessId||owner==0)return true;
            if(DwmGetWindowAttribute(hwnd,14,out int cloaked,4)==0 && cloaked!=0)return true;
            GetClassNameW(hwnd,text,text.Capacity);
            string type=text.ToString();
            if(HiddenClasses.Contains(type)||GetWindowTextW(hwnd,text,text.Capacity)==0)return true;
            string title=text.ToString().Trim();if(title.Length==0)return true;
            int pid=owner;
            if(type=="ApplicationFrameWindow")
            {
                EnumChildWindows(hwnd,(child,data)=>{
                    GetWindowThreadProcessId(child,out int other);
                    if(other==owner||other==0)return true;
                    pid=other;return false;
                },0);
            }
            if(!images.TryGetValue(pid,out string? path))images[pid]=path=ImagePath(pid);
            var file=Path.GetFileName(path).ToLowerInvariant();
            if(file is "shellexperiencehost.exe" or "startmenuexperiencehost.exe" or "textinputhost.exe" or "searchhost.exe" or "lockapp.exe" or "nvidia overlay.exe")return true;
            string key=path.Length==0||file=="applicationframehost.exe"?"pid:"+pid+":"+hwnd:path;
            string id="w"+Catalog.Key(key);
            if(!live.TryGetValue(id,out var group))
            {
                var cached=last?.groups.GetValueOrDefault(id);
                try
                {
                    var matches=catalog.Targets.Where(t=>t.Value.Equals(path,StringComparison.OrdinalIgnoreCase)).Select(t=>t.Key).ToArray();
                    var matched=catalog.Entries.FirstOrDefault(e=>matches.Contains(e.Id));
                    string label=matched?.Name??cached?.Name??Label(path,title);
                    string icon=matched?.Icon??cached?.Icon??(path.Length>0?ShellIcons.Read(path,path):"");
                    group=new Group(id,path,label,icon);
                    next.links[id]=matches;
                    live[id]=group;
                }
                catch { return true; }
            }
            group.Windows.Add(new Window("h"+hwnd,title,hwnd,owner));
            return true;
        },0);
        // Keep a stable left-to-right order when focus changes, with new apps appended.
        if(last!=null)foreach(string id in last.groups.Keys)if(live.Remove(id,out Group? g))next.groups[id]=g;
        foreach(var pair in live.Reverse())next.groups.Add(pair.Key,pair.Value);
        var signature=new StringBuilder();
        foreach(var g in next.groups.Values)
        {
            signature.Append(g.Id).Append(g.Name).AppendJoin(',',next.links[g.Id]);
            foreach(var w in g.Windows)signature.Append(w.Id).Append(w.Title);
        }
        next.Signature=signature.ToString();
        return next;
    }
    public object[] View()=>groups.Values.Select(g=>(object)new{
        g.Id,g.Name,g.Icon,kind="app",matches=links[g.Id],
        canPin=g.Path.Length>0&&!g.Path.Contains(@"\WindowsApps\",StringComparison.OrdinalIgnoreCase)
               &&Path.GetFileName(g.Path).ToLowerInvariant() is not ("systemsettings.exe" or "applicationframehost.exe"),
        windows=g.Windows.Select(w=>new{w.Id,w.Title})
    }).ToArray();
    public IEnumerable<Group> Groups=>groups.Values;
    public Group? Find(string id)=>groups.GetValueOrDefault(id);
    public string? PathToPin(string id)=>Find(id)?.Path;
    public static int OwnerOf(nint hwnd)
    {
        GetWindowThreadProcessId(hwnd,out int owner);
        return owner;
    }
    public static bool Available(Window win)=>IsWindowVisible(win.Handle) && OwnerOf(win.Handle)==win.Owner &&
        (DwmGetWindowAttribute(win.Handle,14,out int cloaked,4)!=0 || cloaked==0);
    public async Task<bool> Activate(string id)
    {
        var win=groups.Values.SelectMany(g=>g.Windows).FirstOrDefault(w=>w.Id==id);
        if(win==null||!Available(win))return false;
        if(IsIconic(win.Handle))
        {
            ShowWindowAsync(win.Handle,9);
            await Task.Delay(60);
        }
        return Available(win) && SetForegroundWindow(win.Handle);
    }
}
