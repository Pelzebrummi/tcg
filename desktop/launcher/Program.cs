using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.Versioning;
using System.Threading;
using System.Windows.Forms;

// The first is what Windows calls the program, for example when the firewall asks.
[assembly: AssemblyTitle("Kartei")]
[assembly: AssemblyProduct("Kartei")]
[assembly: AssemblyVersion("1.0.0.0")]
// Without it Windows treats the program like one from 2010, with old encryption and short paths.
[assembly: TargetFramework(".NETFramework,Version=v4.8")]

static class Program
{
    [STAThread]
    static int Main(string[] args)
    {
        AppDomain.CurrentDomain.AssemblyResolve += (_, wanted) =>
        {
            var bytes = Resource(new AssemblyName(wanted.Name).Name + ".dll");
            return bytes == null ? null : Assembly.Load(bytes);
        };
        ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12 | SecurityProtocolType.Tls13;
        // Every phone holds a few connections, and each of them leads on to the server.
        ServicePointManager.DefaultConnectionLimit = 100;
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);

        bool isFirst;
        using (var running = new Mutex(true, "Local\\" + Places.Id, out isFirst))
        using (var show = new EventWaitHandle(false, EventResetMode.AutoReset, "Local\\" + Places.Id + "-zeigen"))
        using (Shown = new EventWaitHandle(false, EventResetMode.AutoReset, "Local\\" + Places.Id + "-gezeigt"))
        {
            if (args.Contains("--uninstall")) return Uninstall(isFirst, args.Contains("--quiet"));
            if (!isFirst && !TakeOver(running, show)) return 0;
            try
            {
                // Somebody who opens the file from the downloads again wants Kartei, not another one.
                if (!Setup.IsInPlace && File.Exists(Places.Exe))
                {
                    // The copy waits for this name to be free.
                    running.ReleaseMutex();
                    running.Dispose();
                    Setup.MoveIn();
                    return 0;
                }
                Run(show);
                if (Kartei.IsChosen)
                {
                    running.ReleaseMutex();
                    running.Dispose();
                    Setup.MoveIn();
                }
                return 0;
            }
            catch (Exception error)
            {
                Log.Note(error.ToString());
                MessageBox.Show("Kartei konnte nicht starten.\n\n" + error.Message, "Kartei", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return 1;
            }
        }
    }

    /// <summary>The answer of a Kartei that runs: it has come forward.</summary>
    public static EventWaitHandle Shown { get; private set; }

    /// <summary>
    /// Asks the Kartei that runs to come forward. True when it does not answer but ends: somebody has closed it and opens
    /// it again at once, and then this one takes its place.
    /// </summary>
    static bool TakeOver(Mutex running, EventWaitHandle show)
    {
        Shown.Reset();
        for (var end = DateTime.UtcNow.AddSeconds(30); DateTime.UtcNow < end;)
        {
            show.Set();
            if (Shown.WaitOne(200)) return false;
            try
            {
                if (!running.WaitOne(0)) continue;
            }
            catch (AbandonedMutexException)
            {
                // It has ended without giving the name back, and that counts as well.
            }
            show.Reset();
            return true;
        }
        return false;
    }

    static int Uninstall(bool isFirst, bool isQuiet)
    {
        if (!isFirst)
        {
            if (!isQuiet)
                MessageBox.Show("Kartei läuft noch. Schließe es und versuche es noch einmal.", "Kartei", MessageBoxButtons.OK, MessageBoxIcon.Information);
            return 1;
        }
        return Setup.Remove(isQuiet) ? 0 : 1;
    }

    /// <summary>A method of its own, because WebView2 can only be found once Main has said where.</summary>
    [MethodImpl(MethodImplOptions.NoInlining)]
    static void Run(EventWaitHandle show)
    {
        if (Setup.IsInPlace) Files.Drop(Places.OldExe);
        Directory.CreateDirectory(Places.Home);
        var loader = Path.Combine(Places.Home, "WebView2Loader.dll");
        var bytes = Resource("WebView2Loader.dll");
        if (!File.Exists(loader) || new FileInfo(loader).Length != bytes.Length) File.WriteAllBytes(loader, bytes);
        if (!LauncherWindow.CanOpen(Places.Home))
        {
            Log.Note("WebView2 fehlt.");
            var answer = MessageBox.Show(
                "Auf diesem PC fehlt ein Baustein von Windows, mit dem Kartei seine Fenster zeichnet: Microsoft Edge WebView2.\n\n" +
                "Soll die Seite von Microsoft geöffnet werden? Lade dort den „Evergreen Bootstrapper“, führe ihn aus und öffne Kartei danach noch einmal.",
                "Kartei", MessageBoxButtons.YesNo, MessageBoxIcon.Information);
            if (answer == DialogResult.Yes) Process.Start("https://developer.microsoft.com/microsoft-edge/webview2/");
            return;
        }
        Application.ThreadException += (_, error) => Log.Note(error.Exception.ToString());
        var kartei = new Kartei(Text("id.txt"));
        var calls = ThreadPool.RegisterWaitForSingleObject(show, (_, __) => kartei.ShowAgain(), null, -1, false);
        Application.Run(kartei);
        calls.Unregister(null);
        WebWindow.WaitForEnd();
    }

    public static byte[] Resource(string name)
    {
        using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
        {
            if (stream == null) return null;
            var bytes = new byte[stream.Length];
            for (var read = 0; read < bytes.Length;) read += stream.Read(bytes, read, bytes.Length - read);
            return bytes;
        }
    }

    public static string Text(string name)
    {
        return System.Text.Encoding.UTF8.GetString(Resource(name));
    }
}
