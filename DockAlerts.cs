using System.Runtime.InteropServices;
using System.Text.RegularExpressions;

namespace Qiyu;

// A notification from the shell is a request for attention, not a message count.
// Receive it on our own hidden window, without opening the notification database.
internal sealed class ShellFlashes : NativeWindow, IDisposable
{
    [DllImport("user32.dll")] static extern bool RegisterShellHookWindow(nint hwnd);
    [DllImport("user32.dll")] static extern bool DeregisterShellHookWindow(nint hwnd);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int RegisterWindowMessageW(string name);
    readonly int message=RegisterWindowMessageW("SHELLHOOK");
    public bool Listening {get;}
    public event Action<nint>? Flash;
    public event Action? Activated;
    public ShellFlashes()
    {
        CreateHandle(new CreateParams{Caption="Qiyu.ShellEvents", ExStyle=0x08000080, Style=0});
        Listening=message!=0 && RegisterShellHookWindow(Handle);
    }
    protected override void WndProc(ref Message m)
    {
        if(Listening && m.Msg==message)
        {
            switch ((int)m.WParam)
            {
                case 0x8006: Flash?.Invoke(m.LParam); break; // HSHELL_FLASH
                case 4: case 0x8004: Activated?.Invoke(); break;
            }
        }
        base.WndProc(ref m);
    }
    public void Dispose()
    {
        if(Listening)DeregisterShellHookWindow(Handle);
        DestroyHandle();
    }
}

internal sealed class DockAlerts
{
    [DllImport("user32.dll")] internal static extern nint GetForegroundWindow();
    static readonly Regex Counter = new(
        @"(?:^\s*[\[【(（]\s*([0-9]{1,6})\+?\s*(?:条(?:未读|新)?(?:消息)?)?\s*[\]】)）]|(?:微信|WeChat|Weixin|QQ|TIM|WeCom|企业微信|飞书|钉钉|Lark)\s*[\[【(（]\s*([0-9]{1,6})\+?\s*(?:条(?:未读|新)?(?:消息)?)?\s*[\]】)）]\s*$|([0-9]{1,6})\+?\s*条(?:未读|新)消息)",
        RegexOptions.IgnoreCase|RegexOptions.CultureInvariant|RegexOptions.NonBacktracking);
    internal static int Count(string path, string title)
    {
        if(Path.GetFileName(path).ToLowerInvariant() is not
            ("qq.exe" or "qqnt.exe" or "tim.exe" or "wechat.exe" or "weixin.exe" or "wxwork.exe"
             or "dingtalk.exe" or "feishu.exe" or "lark.exe"))return 0;
        var m=Counter.Match(title);
        if(m.Success)for(int i=1;i<m.Groups.Count;i++)if(int.TryParse(m.Groups[i].Value,out int n))return n;
        return 0;
    }

    sealed class State
    {
        internal int Count;
        internal bool Raised;
        internal nint Source;
        internal int Owner;
        internal long IgnoreUntil;
        internal bool Marked=>Raised || Source!=0;
        internal void Clear()
        {
            Raised=false; Source=0; Owner=0;
        }
    }
    readonly Dictionary<string,State> states=[];
    internal static string AppId(string path)=>"w"+Catalog.Key(path);
    State For(string id)
    {
        if(!states.TryGetValue(id,out var state))states[id]=state=new State();
        return state;
    }

    public void Flash(nint hwnd,RunningApps? apps,Catalog catalog)
    {
        int pid=RunningApps.OwnerOf(hwnd);
        if(pid==0 || pid==Environment.ProcessId || GetForegroundWindow()==hwnd)return;
        var group=apps?.Groups.FirstOrDefault(g=>g.Windows.Any(w=>w.Handle==hwnd && w.Owner==pid));
        string id;
        if(group!=null)id=group.Id;
        else
        {
            // Some clients flash an auxiliary window even when the main window is hidden.
            string path=RunningApps.ImagePath(pid);
            if(path.Length==0)return;
            id=AppId(path);
            if(apps?.Find(id)==null && !catalog.Targets.Values.Contains(path,StringComparer.OrdinalIgnoreCase))return;
        }
        Record(id,hwnd,pid);
    }
    internal void Record(string id,nint hwnd,int pid)
    {
        var state=For(id);
        if(Environment.TickCount64<state.IgnoreUntil)return;
        state.Source=hwnd;
        state.Owner=pid;
    }
    public void Dismiss(string id)
    {
        if(!states.TryGetValue(id,out var state))return;
        state.Clear();
        // A Windows flash can arrive in a short burst.
        state.IgnoreUntil=Environment.TickCount64+5000;
    }
    public void Update(IEnumerable<RunningApps.Group> apps, nint fg)
    {
        var visible=new HashSet<string>();
        int active=fg==0?0:RunningApps.OwnerOf(fg);
        foreach(var g in apps)
        {
            visible.Add(g.Id);
            int count=g.Windows.Max(w=>Count(g.Path,w.Title));
            if(count==0 && !states.ContainsKey(g.Id))continue;
            var state=For(g.Id);
            if(count>state.Count)state.Raised=true;
            if(count==0 && state.Count>0)state.Clear();
            state.Count=count;
            if(fg!=0 && g.Windows.Any(w=>w.Handle==fg || w.Owner==active))state.Clear();
        }
        foreach(var (id,state) in states.ToArray())
        {
            if(state.Source!=0 && (state.Owner==active || RunningApps.OwnerOf(state.Source)!=state.Owner))
            {
                state.Source=0; state.Owner=0;
            }
            if(!visible.Contains(id)){state.Count=0;state.Raised=false;}
            if(!state.Marked && state.Count==0 && state.IgnoreUntil<=Environment.TickCount64)states.Remove(id);
        }
    }
    public string[] Marks(Catalog catalog)
    {
        var ids=states.Where(pair=>pair.Value.Marked).Select(pair=>pair.Key).ToHashSet();
        if(ids.Count==0)return [];
        foreach(var pair in catalog.Targets)
            if(ids.Contains(AppId(pair.Value)))ids.Add(pair.Key);
        return ids.Order().ToArray();
    }
}
