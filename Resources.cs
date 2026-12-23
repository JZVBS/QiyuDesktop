using Microsoft.Web.WebView2.Core;
using System.Reflection;

namespace Qiyu;

internal sealed class Resources(CoreWebView2 web, Preferences prefs)
{
    public const string Origin = "https://qiyu.invalid/";
    public const string Page = Origin + "index.html";
    static readonly Dictionary<string, string> Mime = new(StringComparer.OrdinalIgnoreCase)
    {
        [".html"]="text/html; charset=utf-8", [".htm"]="text/html; charset=utf-8",
        [".js"]="text/javascript; charset=utf-8", [".mjs"]="text/javascript; charset=utf-8",
        [".css"]="text/css; charset=utf-8", [".json"]="application/json",
        [".png"]="image/png", [".jpg"]="image/jpeg", [".jpeg"]="image/jpeg",
        [".webp"]="image/webp", [".gif"]="image/gif", [".bmp"]="image/bmp",
        [".avif"]="image/avif", [".svg"]="image/svg+xml", [".woff"]="font/woff", [".woff2"]="font/woff2",
        [".mp4"]="video/mp4", [".m4v"]="video/mp4", [".webm"]="video/webm", [".mov"]="video/quicktime"
    };
    readonly Dictionary<string,string> approved = new();
    static readonly string[] WindowsPhotos = FindBackgrounds();
    static string[] FindBackgrounds()
    {
        var directory=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "Web", "Wallpaper");
        if(!Directory.Exists(directory))return [];
        try
        {
            var options = new EnumerationOptions { RecurseSubdirectories=true, MaxRecursionDepth=2,
                IgnoreInaccessible=true, AttributesToSkip=FileAttributes.ReparsePoint|FileAttributes.Hidden };
            return Directory.EnumerateFiles(directory,"*",options).Where(f=>Kind(f)=="image")
                .OrderBy(f=>f,StringComparer.OrdinalIgnoreCase).ToArray();
        }
        catch(Exception error){Program.Log(error);return [];}
    }
    public static string Kind(string path)
    {
        string type = Mime.GetValueOrDefault(Path.GetExtension(path), "");
        return type.StartsWith("text/html") ? "html" : type.StartsWith("image/") ? "image" :
            type.StartsWith("video/") ? "video" : "";
    }

    public object[] Playlist()
    {
        approved.Clear();
        var imported = prefs.Scenes.Where(p => Kind(p) != "").Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
        var names = new HashSet<string>(imported,StringComparer.OrdinalIgnoreCase);
        return imported.Concat(WindowsPhotos.Where(p=>!names.Contains(p))).Select(path =>
        {
            string id = Catalog.Key(path);
            string host = "wall-" + id.ToLowerInvariant() + ".invalid";
            approved[host] = path;
            return (object)new { id, kind = Kind(path), system=!names.Contains(path),name = Path.GetFileNameWithoutExtension(path),
                url = "https://" + host + "/" + Uri.EscapeDataString(Path.GetFileName(path)) };
        }).ToArray();
    }

    public void Install()
    {
        web.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All, CoreWebView2WebResourceRequestSourceKinds.All);
        web.WebResourceRequested += (_, e) =>
        {
            try { e.Response = Resolve(e); }
            catch (Exception err) { Program.Log(err); e.Response = Denied(); }
        };
        web.NavigationStarting += (_, e) => e.Cancel = e.Uri != Page;
        web.FrameNavigationStarting += (_, e) =>
        {
            if (e.Uri == "about:blank") return;
            e.Cancel = !Uri.TryCreate(e.Uri, UriKind.Absolute, out var u) || u.Scheme != "https" ||
                !approved.TryGetValue(u.Host, out var p) || Kind(p) != "html" ||
                Uri.UnescapeDataString(u.AbsolutePath) != "/" + Path.GetFileName(p);
        };
        web.NewWindowRequested += (_, e) => e.Handled = true;
        web.PermissionRequested += (_, e) => { e.State = CoreWebView2PermissionState.Deny; e.SavesInProfile = false; };
        web.DownloadStarting += (_, e) => e.Cancel = true;
        web.LaunchingExternalUriScheme += (_, e) => e.Cancel = true;
    }

    CoreWebView2WebResourceResponse Denied() => web.Environment.CreateWebResourceResponse(null, 404, "Not Found", "");
    CoreWebView2WebResourceResponse Resolve(CoreWebView2WebResourceRequestedEventArgs e)
    {
        var uri = new Uri(e.Request.Uri);
        if (uri.Scheme != "https" || e.Request.Method != "GET") return Denied();
        string path = Uri.UnescapeDataString(uri.AbsolutePath)[1..];
        if (!Mime.TryGetValue(Path.GetExtension(path), out var mime)) return Denied();
        string headers = $"Content-Type: {mime}\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\n";
        if (uri.Host == "qiyu.invalid")
        {
            using var resource = Assembly.GetExecutingAssembly().GetManifestResourceStream("ui/" + path);
            if (resource == null) return Denied();
            var bytes = new MemoryStream();
            resource.CopyTo(bytes);
            bytes.Position = 0;
            return web.Environment.CreateWebResourceResponse(bytes, 200, "OK", headers +
                "Content-Security-Policy: default-src 'none'; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self' data: https://*.invalid; media-src https://*.invalid; frame-src https://*.invalid; frame-ancestors 'none'; base-uri 'none'");
        }
        if (!approved.TryGetValue(uri.Host, out string? selected)) return Denied();
        string local = selected;
        bool html = Kind(selected) == "html";
        if (path != Path.GetFileName(selected))
        {
            // Relative assets are confined to the imported page's directory. No junctions or ADS.
            if (!html || path.IndexOfAny(['\\', ':', '\0']) >= 0 || Path.IsPathRooted(path)) return Denied();
            local = Path.GetDirectoryName(selected)!;
            foreach (string part in path.Split('/'))
            {
                if (part is "" or "." or ".." || part != part.TrimEnd(' ', '.')) return Denied();
                local = Path.Combine(local, part);
                if ((File.GetAttributes(local) & FileAttributes.ReparsePoint) != 0) return Denied();
            }
        }
        if (!File.Exists(local)) return Denied();
        headers += "Access-Control-Allow-Origin: *\r\n";
        if (html) headers += $"Content-Security-Policy: sandbox allow-scripts; default-src https://{uri.Host} data: blob: 'unsafe-inline'; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'; connect-src https://{uri.Host}\r\n";
        var stream = new FileStream(local, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
        long length = stream.Length;
        if (mime.StartsWith("video/"))
        {
            headers += "Accept-Ranges: bytes\r\n";
            var request = e.Request.Headers;
            if (request.Contains("Range") && System.Net.Http.Headers.RangeHeaderValue.TryParse(request.GetHeader("Range"), out var range)
                && range.Ranges.FirstOrDefault() is { } span && length > 0)
            {
                long start = span.From ?? Math.Max(0, length - (span.To ?? 0));
                long end = Math.Min(span.From.HasValue ? span.To ?? (length - 1) : length - 1, length - 1);
                if (end < start) { stream.Dispose(); return web.Environment.CreateWebResourceResponse(null, 416, "Range Not Satisfiable", $"Content-Range: bytes */{length}"); }
                // Bound each partial response. Never load an entire movie into memory.
                end = Math.Min(end, start + 2 * 1024 * 1024 - 1);
                stream.Position = start;
                var chunk = new byte[end - start + 1];
                using (stream) stream.ReadExactly(chunk);
                headers += $"Content-Length: {chunk.Length}\r\nContent-Range: bytes {start}-{end}/{length}\r\n";
                return web.Environment.CreateWebResourceResponse(new MemoryStream(chunk), 206, "Partial Content", headers);
            }
        }
        return web.Environment.CreateWebResourceResponse(stream, 200, "OK", headers + $"Content-Length: {length}\r\n");
    }
}
