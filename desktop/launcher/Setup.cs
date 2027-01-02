using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Windows.Forms;
using Microsoft.Win32;

/// <summary>Everything Windows has to know about Kartei. All of it belongs to this user, so nobody is asked for a password.</summary>
static class Setup
{
    static readonly string Key = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\" + (Places.Test == null ? "Kartei" : Places.Id);
    static readonly string InMenu = Path.Combine(Places.Shortcuts, "Kartei.lnk");
    static readonly string OnDesktop = Path.Combine(Places.Desktop, "Kartei.lnk");

    static string Self
    {
        get { return Path.GetFullPath(Assembly.GetExecutingAssembly().Location); }
    }

    public static bool IsInPlace
    {
        get { return string.Equals(Self, Path.GetFullPath(Places.Exe), StringComparison.OrdinalIgnoreCase); }
    }

    /// <summary>
    /// Copies this program from the downloads to its place and starts it there. Also repairs: a launcher that is already
    /// there is replaced, and brings itself up to date again.
    /// </summary>
    public static void MoveIn()
    {
        Directory.CreateDirectory(Places.Program);
        File.WriteAllBytes(Places.Exe, File.ReadAllBytes(Self));
        Process.Start(new ProcessStartInfo(Places.Exe) { UseShellExecute = false, WorkingDirectory = Places.Program });
    }

    public static void Register(Installed installed, bool isFirst)
    {
        try
        {
            if (!File.Exists(InMenu)) Link(InMenu);
            // Who has removed it from the desktop does not want it there.
            if (isFirst) Link(OnDesktop);
            using (var key = Registry.CurrentUser.CreateSubKey(Key))
            {
                key.SetValue("DisplayName", "Kartei");
                key.SetValue("DisplayVersion", installed.Version);
                key.SetValue("DisplayIcon", Places.Exe);
                key.SetValue("Publisher", "Kartei");
                key.SetValue("InstallLocation", Places.Program);
                key.SetValue("UninstallString", "\"" + Places.Exe + "\" --uninstall");
                key.SetValue("QuietUninstallString", "\"" + Places.Exe + "\" --uninstall --quiet");
                key.SetValue("URLInfoAbout", "https://github.com/Pelzebrummi/tcg");
                key.SetValue("EstimatedSize", (int)(SizeOf(Places.Program) / 1024), RegistryValueKind.DWord);
                key.SetValue("NoModify", 1, RegistryValueKind.DWord);
                key.SetValue("NoRepair", 1, RegistryValueKind.DWord);
            }
        }
        catch (Exception error)
        {
            // Kartei runs without them as well.
            Log.Note("Verknüpfungen: " + error.Message);
        }
    }

    static long SizeOf(string dir)
    {
        return new DirectoryInfo(dir).EnumerateFiles("*", SearchOption.AllDirectories).Sum(file => file.Length);
    }

    static void Link(string file)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(file));
        var type = Type.GetTypeFromProgID("WScript.Shell");
        var shell = Activator.CreateInstance(type);
        var link = type.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { file });
        Action<string, string> set = (name, value) =>
            link.GetType().InvokeMember(name, BindingFlags.SetProperty, null, link, new object[] { value });
        set("TargetPath", Places.Exe);
        set("WorkingDirectory", Places.Program);
        set("Description", "Meine Kartensammlung");
        link.GetType().InvokeMember("Save", BindingFlags.InvokeMethod, null, link, null);
    }

    /// <summary>Removes the program and leaves the collection. False when the owner has changed their mind.</summary>
    public static bool Remove(bool isQuiet)
    {
        if (!isQuiet)
        {
            var answer = MessageBox.Show(
                "Kartei von diesem PC entfernen?\n\nDeine Sammlung und deine Fotos bleiben in diesem Ordner:\n" + Places.Data,
                "Kartei", MessageBoxButtons.OKCancel, MessageBoxIcon.Question);
            if (answer != DialogResult.OK) return false;
        }
        Files.Drop(InMenu);
        Files.Drop(OnDesktop);
        Registry.CurrentUser.DeleteSubKeyTree(Key, false);
        Files.Drop(Places.Versions);
        Files.Drop(Places.Downloads);
        Files.Drop(Places.Installed);
        Files.Drop(Places.OldExe);
        // This very file is in use until this process has ended. The owner has chosen the folder, so only what is ours
        // goes, and the folder itself only when it is empty.
        var exe = "\"" + Places.Exe + "\"";
        var dir = "\"" + Places.Program + "\"";
        Process.Start(new ProcessStartInfo
        {
            FileName = Path.Combine(Environment.SystemDirectory, "cmd.exe"),
            Arguments = "/d /c for /l %i in (1,1,15) do if exist " + exe + " (ping -n 2 127.0.0.1 >nul & del /q " + exe + " & rmdir " + dir + ")",
            UseShellExecute = false,
            CreateNoWindow = true,
            WorkingDirectory = Path.GetTempPath(),
        });
        return true;
    }
}
