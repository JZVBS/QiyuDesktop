using System.Diagnostics;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace Qiyu;

internal sealed class Preferences
{
    public List<string> Extras { get; set; } = [];
    public List<string> Scenes { get; set; } = [];
    public JsonElement? Layout { get; set; }
    public Dictionary<string, JsonElement> Screens { get; set; } = [];
    public WidgetLayout Widgets { get; set; } = new();

    static string FileName => Path.Combine(Program.Home, "desktop.json");
    public static Preferences Load()
    {
        if (File.Exists(FileName))
            try { return JsonSerializer.Deserialize<Preferences>(File.ReadAllText(FileName)) ?? new(); }
            catch (Exception e) { Program.Log(e); File.Copy(FileName, FileName + ".bak", true); }
        return new();
    }

    public void Save()
    {
        File.WriteAllText(FileName + ".tmp", JsonSerializer.Serialize(this));
        File.Move(FileName + ".tmp", FileName, true);
    }
}

internal record Entry(string Id, string Name, string Kind, string Ext, bool Extra, string Icon);
internal sealed class Catalog
{
    public static readonly string[] Roots = new[] {
        Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),
        Environment.GetFolderPath(Environment.SpecialFolder.CommonDesktopDirectory)
    }.Where(Directory.Exists).Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
    static readonly HashSet<string> Programs = [".exe", ".url", ".bat", ".cmd", ".com", ".appref-ms", ".msc", ".lnk"];
    public static string Key(string path) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(path.ToUpperInvariant())))[..24];

    public readonly Dictionary<string, string> Paths = [];
    public readonly Dictionary<string, string> Targets = [];
    public readonly List<Entry> Entries = [];
    readonly Dictionary<string, (long Stamp, Entry Entry)> cache = [];

    public static Catalog Read(string[] extras, Catalog? previous)
    {
        var next = new Catalog();
        dynamic? shell = null;
        try
        {
            try { shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell")!); }
            catch (Exception ex) { Program.Log(ex); }
            foreach (var folder in Roots)
            {
                try
                {
                    foreach (var item in new DirectoryInfo(folder).EnumerateFileSystemInfos())
                        if ((item.Attributes & (FileAttributes.Hidden | FileAttributes.System)) == 0)
                            Add(item.FullName, false);
                }
                catch (Exception ex) { Program.Log(ex); }
            }
            foreach (string path in extras) Add(path, true);
        }
        finally { if (shell is not null) Marshal.FinalReleaseComObject(shell); }
        return next;

        void Add(string path, bool extra)
        {
            try
            {
                string id = Key(path);
                bool folder = Directory.Exists(path);
                if (!folder && !File.Exists(path) || !next.Paths.TryAdd(id, path)) return;
                string ext = folder ? "" : Path.GetExtension(path).ToLowerInvariant();
                long stamp = File.GetLastWriteTimeUtc(path).Ticks;
                if (previous != null && previous.cache.TryGetValue(id, out var hit) &&
                    hit.Stamp == stamp && hit.Entry.Extra == extra)
                {
                    next.Entries.Add(hit.Entry);
                    if(previous.Targets.TryGetValue(id, out var targetPath)) next.Targets[id] = targetPath;
                    next.cache[id] = hit;
                    return;
                }

                string source = path;
                string kind = folder ? "folder" : Programs.Contains(ext) ? "app" : "file";
                bool shortcut = ext is ".lnk" or ".url" or ".appref-ms";
                if (ext == ".lnk" && shell != null)
                {
                    dynamic? link = null;
                    try
                    {
                        // Reading an existing shortcut does not resolve, execute or rewrite it.
                        link = shell!.CreateShortcut(path);
                        string target = link.TargetPath ?? "";
                        if (Path.IsPathFullyQualified(target) && !target.StartsWith(@"\\"))
                        {
                            if (Directory.Exists(target)) kind = "folder";
                            else if (File.Exists(target))
                            {
                                source = target;
                                string suffix = Path.GetExtension(target).ToLowerInvariant();
                                if (!Programs.Contains(suffix)) { kind = "file"; ext = suffix; }
                            }
                        }
                    }
                    catch { /* Some packaged apps use special shell links. */ }
                    finally { if (link != null) Marshal.FinalReleaseComObject(link); }
                }
                string name = shortcut ? Path.GetFileNameWithoutExtension(path) : Path.GetFileName(path);
                if (name.Length == 0) name = path;
                var icon = kind == "app" ? ShellIcons.Read(path, source) : "";
                if (kind == "app" && Path.GetExtension(source).Equals(".exe", StringComparison.OrdinalIgnoreCase))
                    next.Targets[id] = source;
                var entry = new Entry(id, name, kind, ext.TrimStart('.'), extra, icon);
                next.cache[id] = (stamp, entry);
                next.Entries.Add(entry);
            }
            catch (Exception ex) { Program.Log(ex); }
        }
    }

    public void Launch(string id, bool locate)
    {
        string path = Paths[id];
        if (!Directory.Exists(path) && !File.Exists(path)) throw new FileNotFoundException();
        if (locate) Process.Start(new ProcessStartInfo("explorer.exe", "/select,\"" + path + "\"") { UseShellExecute = true });
        else Process.Start(new ProcessStartInfo(path) { UseShellExecute = true, WorkingDirectory = Path.GetDirectoryName(path) ?? "" });
    }
}

internal static class ShellIcons
{
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct FileInfo
    {
        public nint Icon;
        public int Index;
        public uint Attributes;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string Name;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 80)] public string Type;
    }

    [DllImport("shell32.dll", EntryPoint = "SHGetFileInfoW", CharSet = CharSet.Unicode)]
    static extern nint GetFileInfo(string path, uint attributes, out FileInfo info, uint size, uint flags);
    [DllImport("shell32.dll", EntryPoint = "#727")]
    static extern int SHGetImageList(int size, ref Guid riid, out nint list);
    [DllImport("user32.dll")] static extern bool DestroyIcon(nint icon);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    delegate int GetIcon(nint list, int index, uint flags, out nint icon);

    // Ask the shared image list for the base image, never the shell's overlay mask.
    static Bitmap? Extract(string path)
    {
        if (GetFileInfo(path, 0, out var info, (uint)Marshal.SizeOf<FileInfo>(), 0x4000) == 0) return null;
        Guid iid = new("46EB5926-582E-4017-9FDF-E8998DAA0950");
        foreach (var size in new[] { 4, 2 })
        {
            if (SHGetImageList(size, ref iid, out var list) != 0) continue;
            try
            {
                // IImageList::GetIcon is slot 10 after IUnknown and the seven image operations.
                var fn = Marshal.GetDelegateForFunctionPointer<GetIcon>(Marshal.ReadIntPtr(Marshal.ReadIntPtr(list), 10 * IntPtr.Size));
                if (fn(list, info.Index, 1, out nint h) != 0 || h == 0) continue;
                try
                {
                    using var icon = Icon.FromHandle(h);
                    using var bitmap = icon.ToBitmap();
                    var bounds = ContentBounds(bitmap);
                    if (bounds.Width < 2 || bounds.Height < 2) continue;
                    var output = new Bitmap(112, 112, PixelFormat.Format32bppArgb);
                    using var g = Graphics.FromImage(output);
                    g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                    g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                    float scale = 108f / Math.Max(bounds.Width, bounds.Height);
                    float w = scale * bounds.Width, height = scale * bounds.Height;
                    g.DrawImage(bitmap, new RectangleF(56 - w / 2, 56 - height / 2, w, height), bounds, GraphicsUnit.Pixel);
                    return output;
                }
                finally { DestroyIcon(h); }
            }
            finally { Marshal.Release(list); }
        }
        return null;
    }

    static Rectangle ContentBounds(Bitmap bitmap)
    {
        int w = bitmap.Width, h = bitmap.Height, l = w, t = h, r = 0, b = 0;
        var data = bitmap.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
        try
        {
            var pixels = new byte[data.Stride * h];
            Marshal.Copy(data.Scan0, pixels, 0, pixels.Length);
            for (var y = 0; y < h; y++)
                for (var x = 0; x < w; x++)
                    if (pixels[y * data.Stride + x * 4 + 3] > 12)
                    {
                        l = Math.Min(l, x); t = Math.Min(t, y); r = Math.Max(r, x); b = Math.Max(b, y);
                    }
        }
        finally { bitmap.UnlockBits(data); }
        return Rectangle.FromLTRB(l, t, r + 1, b + 1);
    }

    public static string Read(string path, string source)
    {
        try
        {
            using var image = Extract(path) ?? (source != path ? Extract(source) : null);
            if (image == null) return "";
            using var stream = new MemoryStream();
            image.Save(stream, ImageFormat.Png);
            return "data:image/png;base64," + Convert.ToBase64String(stream.ToArray());
        }
        catch (Exception e) { Program.Log(e); return ""; }
    }
}
