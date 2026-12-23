using System.Runtime.InteropServices;

namespace Qiyu;

// A sibling above Explorer's desktop view. No Explorer window is hidden or modified.
internal sealed class DesktopWindow : NativeWindow, IWin32Window
{
    delegate bool WindowCallback(nint hwnd, nint data);
    [DllImport("user32.dll")] static extern bool EnumWindows(WindowCallback callback, nint data);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern nint FindWindowEx(nint parent, nint after, string type, string? title);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(nint hwnd);
    [DllImport("user32.dll")] static extern bool ScreenToClient(nint hwnd, ref Point p);
    [DllImport("user32.dll")] static extern bool SetWindowPos(nint hwnd, nint after, int x, int y, int w, int h, uint flags);
    [DllImport("user32.dll")] static extern bool ShowWindow(nint hwnd, int command);
    [DllImport("user32.dll")] static extern nint GetWindow(nint window, uint cmd);
    [DllImport("user32.dll")] static extern nint GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool GetWindowRect(nint hwnd, out Rect rect);
    [DllImport("user32.dll")] static extern nint GetAncestor(nint hwnd, uint flags);
    [DllImport("user32.dll")] internal static extern nint WindowFromPoint(Point pt);
    [DllImport("user32.dll")] internal static extern bool IsChild(nint hwnd, nint child);
    [DllImport("user32.dll")] internal static extern bool IsWindow(nint hwnd);
    [StructLayout(LayoutKind.Sequential)] struct Rect { public int L,T,R,B; }

    public nint Parent { get; private set; }
    public Rectangle ScreenBounds { get; private set; }
    public Rectangle Work { get; private set; }

    public static nint Locate()
    {
        nint parent = 0;
        EnumWindows((hwnd, _) =>
        {
            if (!IsWindowVisible(hwnd) || FindWindowEx(hwnd, 0, "SHELLDLL_DefView", null) == 0) return true;
            parent = hwnd;
            return false;
        }, 0);
        return parent;
    }

    public void Attach(nint parent, Screen s)
    {
        Parent = parent;
        Work = s.WorkingArea;
        ScreenBounds = s.Bounds;
        Point location = ScreenBounds.Location;
        ScreenToClient(Parent, ref location);
        CreateHandle(new CreateParams
        {
            Caption = "栖屿桌面", Parent = parent, Style = 0x46000000, // CHILD | CLIPCHILDREN | CLIPSIBLINGS
            X = location.X, Y = location.Y, Width = ScreenBounds.Width, Height = ScreenBounds.Height
        });
    }

    bool BehindExplorer()
    {
        var shell = FindWindowEx(Parent,0,"SHELLDLL_DefView",null);
        for(var item=GetWindow(Handle,3);item!=0;item=GetWindow(item,3))
            if(item==shell)return true;
        return false;
    }
    public bool Update(bool visible, Screen? screen=null)
    {
        bool changed = screen!=null && (ScreenBounds != screen.Bounds || Work != screen.WorkingArea);
        if(screen!=null){ScreenBounds = screen.Bounds; Work = screen.WorkingArea;}
        if (visible && (changed || BehindExplorer() || !IsWindowVisible(Handle)))
        {
            var p = ScreenBounds.Location;
            ScreenToClient(Parent, ref p);
            SetWindowPos(Handle, 0, p.X, p.Y, ScreenBounds.Width, ScreenBounds.Height, 0x50);
        }
        else if (!visible && IsWindowVisible(Handle)) ShowWindow(Handle, 0);
        return changed;
    }

    public bool Covered()
    {
        nint fg = GetForegroundWindow();
        if (fg == 0 || GetAncestor(Handle, 2) == fg || !GetWindowRect(fg, out Rect r)) return false;
        return r.L <= Work.Left + 1 && r.R >= Work.Right - 1 && r.T <= Work.Top + 1 && r.B >= Work.Bottom - 1;
    }
}
