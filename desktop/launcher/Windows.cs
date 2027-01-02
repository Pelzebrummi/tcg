using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Win32;

/// <summary>A window that is filled by a web page and keeps its size on screens of every density.</summary>
abstract class WebWindow : Form
{
    const int DensityChanged = 0x02E0, DarkTitle = 20, Corners = 33;
    static Task<CoreWebView2Environment> environment;
    static int browser;

    protected readonly WebView2 Web = new WebView2 { Dock = DockStyle.Fill };
    protected static readonly bool IsDark = Registry.GetValue(
        @"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", "AppsUseLightTheme", 1) as int? == 0;

    [StructLayout(LayoutKind.Sequential)]
    struct Rect
    {
        public int Left, Top, Right, Bottom;
    }

    [DllImport("dwmapi.dll")]
    static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);

    protected WebWindow()
    {
        Text = "Kartei";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        AutoScaleMode = AutoScaleMode.None;
        StartPosition = FormStartPosition.Manual;
        BackColor = Web.DefaultBackgroundColor = IsDark ? Color.FromArgb(0x1b, 0x21, 0x24) : Color.FromArgb(0xdf, 0xe3, 0xe0);
        Controls.Add(Web);
    }

    protected static float Density
    {
        get { using (var screen = Graphics.FromHwnd(IntPtr.Zero)) return screen.DpiX / 96; }
    }

    protected void Center(float width, float height)
    {
        var area = Screen.FromPoint(Cursor.Position).WorkingArea;
        var size = new Size(Math.Min((int)(width * Density), area.Width), Math.Min((int)(height * Density), area.Height));
        Bounds = new Rectangle(area.X + (area.Width - size.Width) / 2, area.Y + (area.Height - size.Height) / 2, size.Width, size.Height);
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        // Older versions of Windows know neither and do nothing.
        int dark = IsDark ? 1 : 0, round = 2;
        DwmSetWindowAttribute(Handle, DarkTitle, ref dark, 4);
        DwmSetWindowAttribute(Handle, Corners, ref round, 4);
    }

    protected override void WndProc(ref Message m)
    {
        // Pulled to a screen of another density, a window gets the size from Windows that looks the same there.
        if (m.Msg == DensityChanged)
        {
            var next = (Rect)Marshal.PtrToStructure(m.LParam, typeof(Rect));
            Bounds = Rectangle.FromLTRB(next.Left, next.Top, next.Right, next.Bottom);
        }
        base.WndProc(ref m);
    }

    protected async Task Prepare()
    {
        if (environment == null)
        {
            var options = new CoreWebView2EnvironmentOptions();
            // Only for tests. The variable WebView2 has for this is ignored in a program with the rights of an administrator.
            if (Places.Test != null) options.AdditionalBrowserArguments = Environment.GetEnvironmentVariable("KARTEI_BROWSER") ?? "";
            environment = CoreWebView2Environment.CreateAsync(null, Places.Browser, options);
        }
        await Web.EnsureCoreWebView2Async(await environment);
        browser = (int)Web.CoreWebView2.BrowserProcessId;
        var settings = Web.CoreWebView2.Settings;
        settings.AreDevToolsEnabled = false;
        settings.IsStatusBarEnabled = false;
        Web.CoreWebView2.NewWindowRequested += (_, wanted) =>
        {
            wanted.Handled = true;
            Browse(wanted.Uri);
        };
    }

    /// <summary>
    /// Call it when all windows are gone. The next Kartei uses the same profile, and would otherwise join a browser that
    /// is about to end.
    /// </summary>
    public static void WaitForEnd()
    {
        try
        {
            if (browser != 0) Process.GetProcessById(browser).WaitForExit(5000);
        }
        catch (ArgumentException)
        {
            // It has already ended.
        }
    }

    /// <summary>Foreign pages belong into the browser of the owner. Nothing but web addresses gets that far.</summary>
    protected static void Browse(string address)
    {
        Uri uri;
        if (!Uri.TryCreate(address, UriKind.Absolute, out uri)) return;
        if (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps) Process.Start(uri.AbsoluteUri);
    }

    public void ComeForward()
    {
        Show();
        if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
        Activate();
    }
}

/// <summary>The index card that shows what is going on. What it looks like is in ui/.</summary>
class LauncherWindow : WebWindow
{
    string last;

    /// <summary>Until then nobody sees what is presented.</summary>
    public bool IsLoaded { get; private set; }

    /// <summary>What the owner has clicked, for example "retry".</summary>
    public event Action<string> Clicked;

    public static bool CanOpen(string loaderDir)
    {
        CoreWebView2Environment.SetLoaderDllFolderPath(loaderDir);
        try
        {
            return !string.IsNullOrEmpty(CoreWebView2Environment.GetAvailableBrowserVersionString());
        }
        catch (WebView2RuntimeNotFoundException)
        {
            return false;
        }
    }

    public LauncherWindow()
    {
        FormBorderStyle = FormBorderStyle.None;
        MaximizeBox = false;
        Center(760, 480);
    }

    protected override CreateParams CreateParams
    {
        get
        {
            const int MinimizeBox = 0x20000, DropShadow = 0x20000;
            var window = base.CreateParams;
            // Without a frame, a click in the task bar only minimizes with the first and there is no shadow without the other.
            window.Style |= MinimizeBox;
            window.ClassStyle |= DropShadow;
            return window;
        }
    }

    public async Task LoadCard()
    {
        await Prepare();
        Web.CoreWebView2.Settings.AreDefaultContextMenusEnabled = false;
        Web.CoreWebView2.Settings.AreBrowserAcceleratorKeysEnabled = false;
        Web.CoreWebView2.Settings.IsZoomControlEnabled = false;
        Web.CoreWebView2.Settings.IsNonClientRegionSupportEnabled = true;
        Web.CoreWebView2.WebMessageReceived += (_, message) =>
        {
            var text = message.TryGetWebMessageAsString();
            if (text == "minimize") WindowState = FormWindowState.Minimized;
            else if (text == "close") Close();
            else if (Clicked != null) Clicked(text);
        };
        var ready = new TaskCompletionSource<bool>();
        Web.CoreWebView2.NavigationCompleted += (_, __) => ready.TrySetResult(true);
        Web.CoreWebView2.NavigateToString(Program.Text("launcher.html"));
        await ready.Task;
        IsLoaded = true;
        if (last != null) Web.CoreWebView2.PostWebMessageAsJson(last);
    }

    /// <summary>Shows a card. The fields are described in ui/launcher.js.</summary>
    public void Present(object card)
    {
        var next = new JavaScriptSerializer().Serialize(card);
        if (next == last) return;
        last = next;
        if (IsLoaded) Web.CoreWebView2.PostWebMessageAsJson(next);
    }
}

/// <summary>Kartei itself in a window of its own.</summary>
class AppWindow : WebWindow
{
    readonly string address, version;
    readonly Settings settings;

    /// <summary>What the menu of the app asks the launcher for, see src/web/app/launcher.ts.</summary>
    public event Action PhoneWanted, FoldersWanted;

    public AppWindow(string address, string version, Settings settings)
    {
        this.address = address;
        this.version = version;
        this.settings = settings;
        MinimumSize = new Size((int)(380 * Density), (int)(480 * Density));
        Center(1280, 860);
        var kept = settings.Window;
        if (kept != null && kept.Length == 4)
        {
            var bounds = new Rectangle(kept[0], kept[1], kept[2], kept[3]);
            // The screen it was on may be gone.
            if (Screen.FromRectangle(bounds).WorkingArea.IntersectsWith(bounds)) Bounds = bounds;
        }
        if (settings.Maximized) WindowState = FormWindowState.Maximized;
    }

    public async Task Open()
    {
        await Prepare();
        var web = Web.CoreWebView2;
        web.PermissionRequested += (_, wanted) =>
        {
            if (wanted.PermissionKind == CoreWebView2PermissionKind.Camera && wanted.Uri.StartsWith(address, StringComparison.Ordinal))
                wanted.State = CoreWebView2PermissionState.Allow;
        };
        web.NavigationStarting += (_, wanted) =>
        {
            if (wanted.Uri.StartsWith(address, StringComparison.Ordinal)) return;
            wanted.Cancel = true;
            Browse(wanted.Uri);
        };
        web.WebMessageReceived += (_, message) =>
        {
            if (!message.Source.StartsWith(address, StringComparison.Ordinal)) return;
            var text = message.TryGetWebMessageAsString();
            if (text == "phone" && PhoneWanted != null) PhoneWanted();
            if (text == "folders" && FoldersWanted != null) FoldersWanted();
        };
        web.ProcessFailed += (_, failure) =>
        {
            Log.Note("Das Fenster ist abgestürzt: " + failure.ProcessFailedKind);
            if (failure.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) web.Reload();
        };
        if (settings.Shown != version)
        {
            // What the app keeps for times without a server would come up first, and that is the old version.
            await web.Profile.ClearBrowsingDataAsync(CoreWebView2BrowsingDataKinds.ServiceWorkers | CoreWebView2BrowsingDataKinds.CacheStorage);
            settings.Shown = version;
            settings.Save();
        }
        var ready = new TaskCompletionSource<bool>();
        web.NavigationCompleted += (_, __) => ready.TrySetResult(true);
        web.Navigate(address);
        await ready.Task;
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        var bounds = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
        settings.Window = new[] { bounds.X, bounds.Y, bounds.Width, bounds.Height };
        settings.Maximized = WindowState == FormWindowState.Maximized;
        base.OnFormClosing(e);
    }
}
