using System;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Web.Script.Serialization;

/// <summary>Where everything lies. Program and collection are apart, so that removing the program keeps the cards.</summary>
static class Places
{
    /// <summary>Only for tests: a folder that stands for the whole profile, so that nothing real is touched.</summary>
    public static readonly string Test = Environment.GetEnvironmentVariable("KARTEI_HOME");

    static readonly string Local =
        Test ?? Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);

    public static readonly string Program = Path.Combine(Local, "Programs", "Kartei");
    public static readonly string Exe = Path.Combine(Program, "Kartei.exe");
    public static readonly string OldExe = Path.Combine(Program, "Kartei-alt.exe");
    public static readonly string Installed = Path.Combine(Program, "installiert.json");
    public static readonly string Versions = Path.Combine(Program, "versionen");
    public static readonly string Downloads = Path.Combine(Program, "laden");

    public static readonly string Home = Path.Combine(Local, "Kartei");
    public static readonly string Data = Path.Combine(Home, "daten");
    public static readonly string Settings = Path.Combine(Home, "einstellungen.json");
    public static readonly string Browser = Path.Combine(Home, "fenster");
    public static readonly string Log = Path.Combine(Home, "protokoll.txt");
    /// <summary>The databases as they were before a new version is tried.</summary>
    public static readonly string Before = Path.Combine(Home, "vor-update");

    public static readonly string Shortcuts = Test != null
        ? Path.Combine(Test, "Startmenü")
        : Environment.GetFolderPath(Environment.SpecialFolder.Programs);
    public static readonly string Desktop = Test != null
        ? Path.Combine(Test, "Desktop")
        : Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);

    /// <summary>Differs for every place, so that a test never meets the real Kartei.</summary>
    public static readonly string Id = "Kartei-" + Hash(Encoding.UTF8.GetBytes(Program.ToLowerInvariant())).Substring(0, 12);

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

    /// <summary>Complete or not at all, also when the power goes.</summary>
    public static void Write(string file, object value)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(file));
        var next = file + ".neu";
        using (var stream = new FileStream(next, FileMode.Create))
        {
            var bytes = Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(value));
            stream.Write(bytes, 0, bytes.Length);
            stream.Flush(true);
        }
        if (File.Exists(file)) File.Replace(next, file, null);
        else File.Move(next, file);
    }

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

    public Settings()
    {
        Port = 4280;
        OpensAtOnce = true;
    }

    public void Save()
    {
        Files.Write(Places.Settings, this);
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
