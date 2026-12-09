using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

internal static class Immersive
{
    private const int GWL_STYLE = -16;
    private const int GWL_EXSTYLE = -20;
    private const int WS_POPUP = unchecked((int)0x80000000);
    private const int WS_VISIBLE = 0x10000000;
    private const int WS_CLIPCHILDREN = 0x02000000;
    private const uint SWP_FRAMECHANGED = 0x0020;
    private const uint SWP_SHOWWINDOW = 0x0040;

    [StructLayout(LayoutKind.Sequential)]
    private struct RECT { public int Left, Top, Right, Bottom; }

    [DllImport("user32.dll")]
    private static extern int GetWindowLong(IntPtr hWnd, int nIndex);
    [DllImport("user32.dll")]
    private static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong);
    [DllImport("user32.dll")]
    private static extern bool SetWindowPos(IntPtr hWnd, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32.dll")]
    private static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
    [DllImport("user32.dll")]
    private static extern bool ShowWindow(IntPtr hWnd, int cmd);
    [DllImport("user32.dll")]
    private static extern bool IsWindow(IntPtr hWnd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr FindWindow(string cls, string title);
    [DllImport("user32.dll")]
    private static extern bool SetForegroundWindow(IntPtr hWnd);

    private static string StatePath
    {
        get { return Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "data", ".immersive-state.txt"); }
    }

    private static IntPtr FindAppWindow()
    {
        foreach (Process p in Process.GetProcesses())
        {
            try
            {
                if (p.MainWindowHandle != IntPtr.Zero &&
                    p.MainWindowTitle != null &&
                    p.MainWindowTitle.IndexOf("Stellar Atlas", StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    return p.MainWindowHandle;
                }
            }
            catch { }
        }
        return IntPtr.Zero;
    }

    private static int FindAppPid(IntPtr hwnd)
    {
        foreach (Process p in Process.GetProcesses())
        {
            try
            {
                if (p.MainWindowHandle == hwnd) return p.Id;
            }
            catch { }
        }
        return 0;
    }

    private static IntPtr[] Taskbars()
    {
        IntPtr main = FindWindow("Shell_TrayWnd", null);
        IntPtr second = FindWindow("Shell_SecondaryTrayWnd", null);
        if (second == IntPtr.Zero) return new IntPtr[] { main };
        return new IntPtr[] { main, second };
    }

    private static void Restore()
    {
        if (!File.Exists(StatePath)) return;
        try
        {
            string[] lines = File.ReadAllLines(StatePath);
            long hwndValue = 0;
            int style = 0;
            int exStyle = 0;
            int left = 0, top = 0, right = 0, bottom = 0;
            string trayLine = "";
            foreach (string line in lines)
            {
                int eq = line.IndexOf('=');
                if (eq < 0) continue;
                string key = line.Substring(0, eq);
                string value = line.Substring(eq + 1);
                if (key == "hwnd") long.TryParse(value, out hwndValue);
                else if (key == "style") int.TryParse(value, out style);
                else if (key == "exstyle") int.TryParse(value, out exStyle);
                else if (key == "left") int.TryParse(value, out left);
                else if (key == "top") int.TryParse(value, out top);
                else if (key == "right") int.TryParse(value, out right);
                else if (key == "bottom") int.TryParse(value, out bottom);
                else if (key == "trays") trayLine = value;
            }
            IntPtr hwnd = new IntPtr(hwndValue);
            if (hwnd != IntPtr.Zero && IsWindow(hwnd))
            {
                SetWindowLong(hwnd, GWL_STYLE, style);
                SetWindowLong(hwnd, GWL_EXSTYLE, exStyle);
                SetWindowPos(hwnd, IntPtr.Zero, left, top, right - left, bottom - top, SWP_FRAMECHANGED | SWP_SHOWWINDOW);
                ShowWindow(hwnd, 9);
                SetForegroundWindow(hwnd);
            }
            if (!string.IsNullOrEmpty(trayLine))
            {
                foreach (string item in trayLine.Split(','))
                {
                    long value;
                    if (long.TryParse(item, out value) && value != 0)
                    {
                        ShowWindow(new IntPtr(value), 1);
                    }
                }
            }
        }
        catch { }
        try { File.Delete(StatePath); } catch { }
    }

    private static void Apply()
    {
        Restore();
        IntPtr hwnd = FindAppWindow();
        if (hwnd == IntPtr.Zero) Environment.Exit(2);
        int style = GetWindowLong(hwnd, GWL_STYLE);
        int exStyle = GetWindowLong(hwnd, GWL_EXSTYLE);
        RECT rect;
        GetWindowRect(hwnd, out rect);
        IntPtr[] trays = Taskbars();
        StringBuilder trayValues = new StringBuilder();
        foreach (IntPtr tray in trays)
        {
            if (trayValues.Length > 0) trayValues.Append(',');
            trayValues.Append(tray.ToInt64().ToString());
        }
        StringBuilder state = new StringBuilder();
        state.AppendLine("hwnd=" + hwnd.ToInt64());
        state.AppendLine("style=" + style);
        state.AppendLine("exstyle=" + exStyle);
        state.AppendLine("left=" + rect.Left);
        state.AppendLine("top=" + rect.Top);
        state.AppendLine("right=" + rect.Right);
        state.AppendLine("bottom=" + rect.Bottom);
        state.AppendLine("trays=" + trayValues.ToString());
        File.WriteAllText(StatePath, state.ToString(), Encoding.UTF8);

        int popupStyle = WS_POPUP | WS_VISIBLE | WS_CLIPCHILDREN;
        SetWindowLong(hwnd, GWL_STYLE, popupStyle);
        Rectangle screen = Screen.PrimaryScreen.Bounds;
        SetWindowPos(hwnd, IntPtr.Zero, screen.Left, screen.Top, screen.Width, screen.Height, SWP_FRAMECHANGED | SWP_SHOWWINDOW);
        ShowWindow(hwnd, 3);
        SetForegroundWindow(hwnd);
        foreach (IntPtr tray in trays) ShowWindow(tray, 0);

        int pid = FindAppPid(hwnd);
        if (pid > 0)
        {
            try
            {
                ProcessStartInfo info = new ProcessStartInfo();
                info.FileName = Application.ExecutablePath;
                info.Arguments = "/watch " + pid.ToString();
                info.UseShellExecute = false;
                info.CreateNoWindow = true;
                info.WindowStyle = ProcessWindowStyle.Hidden;
                Process.Start(info);
            }
            catch { }
        }
    }

    [STAThread]
    private static void Main(string[] args)
    {
        string mode = args.Length > 0 ? args[0].ToLowerInvariant() : "/on";
        if (mode == "/off" || mode == "-off")
        {
            Restore();
            return;
        }
        if (mode == "/watch")
        {
            int pid = 0;
            if (args.Length > 1) int.TryParse(args[1], out pid);
            if (pid > 0)
            {
                try
                {
                    Process p = Process.GetProcessById(pid);
                    p.WaitForExit();
                }
                catch { }
            }
            Restore();
            return;
        }
        Apply();
    }
}
