using System.Diagnostics;

namespace Qiyu;

// Per-screen folder tree. The WebView can only refer to rows already issued on
// this screen. Closing a branch drops its children and any pending enumeration.
internal sealed class DiskTree : IDisposable
{
    internal record Volume(string Path,string Name,string Letter,long Free,long Total);
    record Item(string Name,bool Folder,Volume? Drive=null,string? Directory=null);
    sealed class Branch(string path,bool folder,bool search=false)
    {
        internal readonly string Path=path;
        internal readonly bool Folder=folder;
        internal readonly bool Search=search;
        internal string? SearchId;
        internal DriveSearch? Cursor;
        internal int NextPage=-1;
        internal readonly List<string> Children=[];
        internal CancellationTokenSource? Pending;
        internal Task<Item[]>? Listing;
        internal int Request;
    }
    readonly Dictionary<string,Branch> branches=new() {["root"]=new("",true)};
    const int PageSize=60;
    int serial;

    // Walk only after a drive query. Keep pending names between pages, never an
    // open directory handle. A short slice lets the UI show early matches.
    sealed class DriveSearch(string root,string term)
    {
        readonly Stack<string> folders=new([root]);
        readonly Queue<Item> matches=new();
        readonly EnumerationOptions options=new(){
            IgnoreInaccessible=true,
            AttributesToSkip=FileAttributes.Hidden|FileAttributes.System|FileAttributes.ReparsePoint
        };
        public bool More=>folders.Count!=0||matches.Count!=0;
        public Item[] Take(int count,CancellationToken token)
        {
            var timer=Stopwatch.StartNew();
            while(matches.Count<count && folders.TryPop(out var dir))
            {
                token.ThrowIfCancellationRequested();
                try
                {
                    foreach(var entry in new DirectoryInfo(dir).EnumerateFileSystemInfos("*",options))
                    {
                        token.ThrowIfCancellationRequested();
                        bool folder=entry is DirectoryInfo;
                        if(folder)folders.Push(entry.FullName);
                        if(entry.Name.Contains(term,StringComparison.CurrentCultureIgnoreCase))
                            matches.Enqueue(new Item(entry.Name,folder,Directory:dir));
                    }
                }
                catch(Exception e) when(dir!=root && e is IOException or UnauthorizedAccessException or System.Security.SecurityException){}
                if(timer.ElapsedMilliseconds>=180)break;
            }
            var result=new Item[Math.Min(count,matches.Count)];
            for(int i=0;i<result.Length;i++)result[i]=matches.Dequeue();
            return result;
        }
    }

    internal static Volume[] Drives()
    {
        var list=new List<Volume>();
        foreach(var disk in DriveInfo.GetDrives())
        {
            try
            {
                if(disk.DriveType is not (DriveType.Fixed or DriveType.Removable) || !disk.IsReady)continue;
                string label=disk.VolumeLabel;
                if(string.IsNullOrWhiteSpace(label))label=disk.DriveType==DriveType.Fixed?"本地磁盘":"移动磁盘";
                list.Add(new Volume(disk.Name,label,disk.Name.TrimEnd('\\'),disk.AvailableFreeSpace,disk.TotalSize));
            }
            catch(Exception e) when(e is IOException or UnauthorizedAccessException){}
        }
        return list.ToArray();
    }
    static Item[] Read(string path,CancellationToken token)
    {
        if(path.Length==0)
        {
            var volumes=Drives();
#if DEBUG
            if(Diagnostics.Check)volumes=Diagnostics.SampleVolumes();
#endif
            return volumes.Select(v=>new Item(v.Name,true,v)).ToArray();
        }
        var info=new DirectoryInfo(path);
        var options=new EnumerationOptions{
            RecurseSubdirectories=false,IgnoreInaccessible=false,
            AttributesToSkip=FileAttributes.Hidden|FileAttributes.System
        };
        var rows=new List<Item>();
        foreach(var entry in info.EnumerateFileSystemInfos("*",options))
        {
            token.ThrowIfCancellationRequested();
            rows.Add(new Item(entry.Name,entry is DirectoryInfo));
        }
        rows.Sort((a,b)=>a.Folder!=b.Folder?(a.Folder?-1:1):StringComparer.CurrentCultureIgnoreCase.Compare(a.Name,b.Name));
        return rows.ToArray();
    }
    void ForgetChildren(Branch node)
    {
        foreach(string child in node.Children)
        {
            Collapse(child);
            if(branches[child].SearchId is string searchId)branches.Remove(searchId);
            branches.Remove(child);
        }
        node.Children.Clear();
    }
    public void Collapse(string id)
    {
        if(!branches.TryGetValue(id,out var node))return;
        if(node.SearchId!=null)Collapse(node.SearchId);
        node.Pending?.Cancel();
        node.Pending?.Dispose();
        node.Pending=null;
        node.Listing=null;
        node.Cursor=null;
        node.NextPage=-1;
        node.Request=-1;
        ForgetChildren(node);
    }
    public async Task<object?> Browse(string id,int request,string term,int offset,Action<object> progress)
    {
        if(!branches.TryGetValue(id,out var node) || !node.Folder || offset<0 || term.Length>200)return null;
        if(node.Search)
        {
            if(string.IsNullOrWhiteSpace(term))return null;
            if(offset==0)Collapse(id);
            else if(offset!=node.NextPage)return null;
            // A search cursor can have only one page in flight.
            node.NextPage=-1;
        }
        else if(offset==0)ForgetChildren(node);
        node.Request=request;
        var source=node.Pending??=new CancellationTokenSource();
        var token=source.Token;
        bool Current()=>node.Request==request && node.Pending==source;
        object Rows(IEnumerable<Item> batch,int start,bool more,bool searching=false)
        {
            var rows=new List<object>();
            foreach(var item in batch)
            {
                var v=item.Drive;
                string key="v"+(++serial);
                var child=branches[key]=new Branch(v?.Path??Path.Combine(item.Directory??node.Path,item.Name),item.Folder);
                if(v!=null)
                {
                    child.SearchId="s"+key;
                    branches[child.SearchId]=new Branch(v.Path,true,true);
                }
                node.Children.Add(key);
                rows.Add(new{id=key,name=item.Name,kind=v!=null?"drive":item.Folder?"folder":"file",
                    letter=v?.Letter,free=v?.Free,total=v?.Total,searchId=child.SearchId,
                    parent=item.Directory==null?null:Path.GetRelativePath(node.Path,item.Directory)});
            }
            return new{type="diskRows",id,request,offset=start,rows,more,searching};
        }
        try
        {
            if(node.Search)
            {
                var cursor=node.Cursor??=new DriveSearch(node.Path,term);
                int remaining=PageSize;
                while(true)
                {
                    var batch=await Task.Run(()=>cursor.Take(remaining,token),token);
                    if(!Current())return null;
                    remaining-=batch.Length;
                    if(!cursor.More||remaining==0)
                    {
                        if(cursor.More)node.NextPage=node.Children.Count+batch.Length;
                        return Rows(batch,node.Children.Count,cursor.More);
                    }
                    if(batch.Length>0)progress(Rows(batch,node.Children.Count,false,true));
                }
            }
            node.Listing??=Task.Run(()=>Read(node.Path,token),token);
            var all=await node.Listing;
            if(!Current())return null;
            return Rows(all.Skip(offset).Take(PageSize),offset,all.Length-offset>PageSize);
        }
        catch(OperationCanceledException){return null;}
        catch(Exception e) when(e is IOException or UnauthorizedAccessException or System.Security.SecurityException or ArgumentException)
        {
            if(!Current())return null;
            Collapse(id);
            return new{type="diskRows",id,request,offset,error=e is UnauthorizedAccessException?
                "没有权限查看此文件夹":"无法读取，文件夹可能已移动或磁盘已断开"};
        }
    }
    public bool Reveal(string id)
    {
        if(id=="root" || !branches.TryGetValue(id,out var node) || node.Search)return false;
        if(Diagnostics.Check)return true;
        var info=new ProcessStartInfo("explorer.exe"){UseShellExecute=false};
        info.Arguments=(node.Folder?"":"/select,")+"\""+node.Path+"\"";
        Process.Start(info);
        return true;
    }
    public void Dispose()=>Collapse("root");
}
