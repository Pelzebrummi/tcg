using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

/// <summary>Where everything lies. Program and collection are apart, so that removing the program keeps the cards.</summary>
static class Places
{
    /// <summary>Only for tests: a folder that stands for the whole profile, so that nothing real is touched.</summary>
    public static readonly string Test = Environment.GetEnvironmentVariable("KARTEI_HOME");

    static readonly string Local =
        Test ?? Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);

    /// <summary>The one folder that never moves. It holds what has to be found before anything else is known.</summary>
    public static readonly string Home = Path.Combine(Local, "Kartei");
    public static readonly string Folders = Path.Combine(Home, "ordner.json");
    public static readonly string Settings = Path.Combine(Home, "einstellungen.json");
    public static readonly string Browser = Path.Combine(Home, "fenster");
    public static readonly string Log = Path.Combine(Home, "protokoll.txt");

    public static readonly string DefaultProgram = Path.Combine(Local, "Programs", "Kartei");
    public static readonly string DefaultData = Path.Combine(Home, "daten");

    static Folders chosen;
    static Folders Chosen { get { return chosen ?? (chosen = global::Folders.Load()); } }

    public static string Program { get { return Chosen.Program; } }
    public static string Data { get { return Chosen.Data; } }
    public static bool IsDataUsed { get { return Chosen.IsUsed; } }

    public static string Exe { get { return Path.Combine(Program, "Kartei.exe"); } }
    public static string OldExe { get { return Path.Combine(Program, "Kartei-alt.exe"); } }
    public static string Installed { get { return Path.Combine(Program, "installiert.json"); } }
    public static string Versions { get { return Path.Combine(Program, "versionen"); } }
    public static string Downloads { get { return Path.Combine(Program, "laden"); } }
    /// <summary>The databases as they were before a new version is tried.</summary>
    public static string Before { get { return Path.Combine(Data, "vor-update"); } }

    /// <summary>From now on everything uses these folders, also after the next start.</summary>
    public static void Choose(string program, string data, bool isUsed)
    {
        var next = new Folders { Program = program, Data = data, IsUsed = isUsed };
        next.Save();
        chosen = next;
    }

    public static readonly string Shortcuts = Test != null
        ? Path.Combine(Test, "Startmenü")
        : Environment.GetFolderPath(Environment.SpecialFolder.Programs);
    public static readonly string Desktop = Test != null
        ? Path.Combine(Test, "Desktop")
        : Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);

    /// <summary>Differs for every place, so that a test never meets the real Kartei.</summary>
    public static readonly string Id = "Kartei-" + Hash(Encoding.UTF8.GetBytes(Home.ToLowerInvariant())).Substring(0, 12);

    public static string Hash(byte[] bytes)
    {
        using (var sha = SHA256.Create()) return Hex(sha.ComputeHash(bytes));
    }

    public static string Hex(byte[] hash)
    {
        return BitConverter.ToString(hash).Replace("-", "").ToLowerInvariant();
    }
}

static class Files
{
    /// <summary>A missing or broken file counts as empty: everything in these files can be done without.</summary>
    public static T Read<T>(string file) where T : new()
    {
        try
        {
            var value = new JavaScriptSerializer().Deserialize<T>(File.ReadAllText(file));
            return value == null ? new T() : value;
        }
        catch (Exception)
        {
            return new T();
        }
    }

    /// <summary>
    /// Copies a file and waits until the disk has it. Without that a power cut can leave an empty copy behind, although
    /// everything that came after it is there.
    /// </summary>
    public static void Copy(string from, string to)
    {
        using (var source = new FileStream(from, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
        using (var target = new FileStream(to, FileMode.CreateNew))
        {
            source.CopyTo(target, 1 << 20);
            target.Flush(true);
        }
        File.SetLastWriteTimeUtc(to, File.GetLastWriteTimeUtc(from));
    }

    public static void WriteText(string file, string text)
    {
        using (var stream = new FileStream(file, FileMode.Create))
        {
            var bytes = Encoding.UTF8.GetBytes(text);
            stream.Write(bytes, 0, bytes.Length);
            stream.Flush(true);
        }
    }

    /// <summary>Complete or not at all, also when the power goes.</summary>
    public static void Write(string file, object value)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(file));
        var next = file + ".neu";
        WriteText(next, new JavaScriptSerializer().Serialize(value));
        // File.Replace would do it in two steps, and in between there is no file.
        const int Replace = 1, WriteThrough = 8;
        // A virus scanner may be looking at the old one.
        for (var attempt = 1; !MoveFileEx(next, file, Replace | WriteThrough); attempt++)
        {
            var reason = Marshal.GetHRForLastWin32Error();
            if (attempt == 20) throw new IOException(file, reason);
            Thread.Sleep(100);
        }
    }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern bool MoveFileEx(string from, string to, int how);

    /// <summary>What cannot be deleted now is left for the next start.</summary>
    public static void Drop(string path)
    {
        try
        {
            if (Directory.Exists(path)) Directory.Delete(path, true);
            else File.Delete(path);
        }
        catch (Exception error)
        {
            Log.Write("Nicht gelöscht: " + path + ", " + error.Message);
        }
    }
}

/// <summary>What the owner has chosen. Lies with the collection and survives a new installation.</summary>
class Settings
{
    public int Port { get; set; }
    public bool Phone { get; set; }
    /// <summary>Opens Kartei as soon as it runs, without a click in the launcher.</summary>
    public bool OpensAtOnce { get; set; }
    public int[] Window { get; set; }
    public bool Maximized { get; set; }
    /// <summary>The version the window has shown last.</summary>
    public string Shown { get; set; }

    public Settings()
    {
        Port = 4280;
        OpensAtOnce = true;
    }

    /// <summary>Not being able to remember a window or a switch is no reason to stop.</summary>
    public void Save()
    {
        try
        {
            Files.Write(Places.Settings, this);
        }
        catch (Exception error)
        {
            Log.Note("Die Einstellungen sind nicht gespeichert: " + error.Message);
        }
    }
}

static class Log
{
    static readonly object Gate = new object();

    public static void Write(string line)
    {
        lock (Gate)
        {
            try
            {
                Directory.CreateDirectory(Places.Home);
                var file = new FileInfo(Places.Log);
                if (file.Exists && file.Length > 2000000)
                {
                    var old = Path.Combine(Places.Home, "protokoll-alt.txt");
                    File.Delete(old);
                    file.MoveTo(old);
                }
                File.AppendAllText(Places.Log, line + Environment.NewLine, Encoding.UTF8);
            }
            catch (Exception)
            {
                // Without a log Kartei still works.
            }
        }
    }

    public static void Note(string line)
    {
        Write(DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + " Launcher: " + line);
    }
}
