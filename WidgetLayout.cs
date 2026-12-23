using System.Text.Json;

namespace Qiyu;

// The host owns a single assignment per widget. Display-local coordinates live
// separately in Screens so a disconnected display can reclaim its layout.
internal sealed class WidgetLayout
{
    public Dictionary<string,string> Owners {get;set;}=[];
    public bool Expanded {get;set;}
    public bool Rail {get;set;}=true;
    public JsonElement? ClockLook {get;set;}
    internal record Monitor(string Key,string Name);
    internal Monitor[] Displays {get;private set;}=[];
    internal string Primary=>Displays[0].Key;
    static bool Flag(JsonElement space,string key,bool fallback=false)=>
        space.ValueKind==JsonValueKind.Object && space.TryGetProperty(key,out var value)
            ? value.ValueKind==JsonValueKind.True:fallback;
    static bool Has(JsonElement value,string name)=>value.ValueKind==JsonValueKind.Object && value.TryGetProperty(name,out _);
    static IEnumerable<string> Groups(JsonElement? layout)
    {
        if(layout is not {} data || !Has(data,"groups") || data.GetProperty("groups").ValueKind!=JsonValueKind.Array)yield break;
        foreach(var group in data.GetProperty("groups").EnumerateArray())
            if(Has(group,"id") && group.GetProperty("id").GetString() is string id && id.StartsWith('g'))yield return id;
    }

    internal void Connect(Monitor[] displays,Preferences prefs)
    {
        Displays=displays;
        if(Owners.ContainsKey("launcher"))return;
        // Migrate desktop 1.4 once. Prefer a deliberately positioned instance
        // over a default copy, then the primary screen for ties.
        var order=displays.Select(d=>d.Key).Concat(prefs.Screens.Keys).Distinct().Where(prefs.Screens.ContainsKey).ToArray();
        JsonElement Space(string key)=>prefs.Screens.GetValueOrDefault(key);
        string Pick(string item,string hidden,bool defaultHidden=false)
        {
            if(order.Length==0)return defaultHidden?"":Primary;
            var enabled=order.Where(key=>!Flag(Space(key),hidden,defaultHidden)).ToArray();
            if(enabled.Length==0)return "";
            return enabled.FirstOrDefault(key=>Has(Space(key),item)) ?? (enabled.Contains(Primary)?Primary:enabled[0]);
        }
        Owners["clock"]=Pick("clock","noClock",!Flag(prefs.Layout??default,"clock",true));
        Owners["calendar"]=Pick("calendar","noCalendar");
        Owners["volumes"]=Pick("volumes","noDrives");
        var rail=Pick("rail","noRail");
        Rail=rail.Length>0;
        var open=order.FirstOrDefault(k=>Flag(Space(k),"boardOpen"));
        Expanded=open!=null;
        Owners["launcher"]=open??(Rail?rail:Primary);
        foreach(var id in Groups(prefs.Layout))
            Owners[id]=order.FirstOrDefault(k=>Has(Space(k),"windows") && Has(Space(k).GetProperty("windows"),id))??"";
        RememberClock(Space(Owners["clock"]));
    }
    internal void RememberClock(JsonElement space)
    {
        JsonElement? Value(string key)=>Has(space,key)?space.GetProperty(key):null;
        ClockLook=JsonSerializer.SerializeToElement(new{clockStyle=Value("clockStyle"),dialScale=Value("dialScale"),digitalScale=Value("digitalScale")});
    }
    internal void Prune(JsonElement layout)
    {
        var ids=Groups(layout).ToHashSet();
        foreach(string id in Owners.Keys.Where(k=>k.StartsWith('g')&&!ids.Contains(k)).ToArray())Owners.Remove(id);
    }
    internal string Owner(string key)
    {
        var saved=Owners.GetValueOrDefault(key,"");
        if(saved.Length==0)return "";
        return Displays.Any(m=>m.Key==saved)?saved:Primary;
    }
    internal bool Assign(string id,string dest,JsonElement command,JsonElement? layout)
    {
        if(id is not ("clock" or "calendar" or "volumes" or "launcher") && !Groups(layout).Contains(id))return false;
        if(dest.Length>0 && !Displays.Any(m=>m.Key==dest))return false;
        if(id=="launcher")
        {
            if(dest.Length==0)return false;
            Expanded=Flag(command,"expanded",Expanded);
            Rail=Flag(command,"rail",Rail);
        }
        Owners[id]=dest;
        return true;
    }
    internal object View()=>new{
        displays=Displays,owners=Owners.Keys.ToDictionary(k=>k,Owner),expanded=Expanded,rail=Rail,clock=ClockLook
    };
}
