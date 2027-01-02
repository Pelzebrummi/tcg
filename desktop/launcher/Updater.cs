using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;

/// <summary>A reason the owner can read.</summary>
class Trouble : Exception
{
    public Trouble(string message, Exception cause = null) : base(message, cause) { }
}

class Piece
{
    public string Id { get; set; }
    public string File { get; set; }
    public long Size { get; set; }
    public string Sha256 { get; set; }
}

/// <summary>desktop.json of a release, written by desktop/build.ts.</summary>
class News
{
    public string Version { get; set; }
    public string Build { get; set; }
    /// <summary>Address of the folder all files lie in.</summary>
    public string Base { get; set; }
    public string Notes { get; set; }
    public Piece Launcher { get; set; }
    public Piece Runtime { get; set; }
    public Piece App { get; set; }
}

/// <summary>What is installed. Names a version only after it has started once.</summary>
class Installed
{
    public string Version { get; set; }
    public string Build { get; set; }
    public string Runtime { get; set; }
    /// <summary>A version that did not start here. It is not tried again.</summary>
    public string Bad { get; set; }

    public Installed Next(News news)
    {
        return new Installed { Version = news.Version, Build = news.Build, Runtime = news.Runtime.Id };
    }

    public string RuntimeDir
    {
        get { return Path.Combine(Places.Versions, "runtime-" + Runtime); }
    }

    /// <summary>Inside the runtime, because Node looks for packages in the folders above the program.</summary>
    public string AppDir
    {
        get { return Path.Combine(RuntimeDir, Regex.Replace(Version ?? "", @"[^\w.]", "-")); }
    }

    public bool IsComplete
    {
        get
        {
            return !string.IsNullOrEmpty(Version) && !string.IsNullOrEmpty(Runtime) && Directory.Exists(AppDir)
                && File.Exists(Path.Combine(RuntimeDir, "node.exe"));
        }
    }
}

/// <summary>Fetches and unpacks. Nothing that is installed changes before the new files are complete and checked.</summary>
static class Updater
{
    const string Releases = "https://github.com/Pelzebrummi/tcg/releases/";
    const string Agent = "Kartei/1.0.0 (self-hosted card collection)";

    /// <summary>Only for tests: another address of desktop.json.</summary>
    static readonly string TestSource = Environment.GetEnvironmentVariable("KARTEI_UPDATES");

    static HttpWebRequest Ask(string url, int timeout)
    {
        var request = (HttpWebRequest)WebRequest.Create(url);
        request.UserAgent = Agent;
        request.Timeout = timeout;
        request.ReadWriteTimeout = 30000;
        return request;
    }

    /// <summary>The newest release, null when it cannot be asked for.</summary>
    public static News Look(int timeout)
    {
        try
        {
            var request = Ask(TestSource ?? Releases + "latest/download/desktop.json", timeout);
            request.ReadWriteTimeout = timeout;
            using (var response = request.GetResponse())
            using (var reader = new StreamReader(response.GetResponseStream(), Encoding.UTF8))
            {
                var news = new JavaScriptSerializer().Deserialize<News>(reader.ReadToEnd());
                Check(news);
                return news;
            }
        }
        catch (Exception error)
        {
            Log.Note("Keine Auskunft über neue Versionen: " + error.Message);
            return null;
        }
    }

    static void Check(News news)
    {
        if (news == null || string.IsNullOrEmpty(news.Version)) throw new InvalidDataException("desktop.json is empty");
        if (TestSource == null && !news.Base.StartsWith(Releases + "download/", StringComparison.Ordinal))
            throw new InvalidDataException("desktop.json names a foreign address");
        foreach (var piece in new[] { news.Launcher, news.Runtime, news.App })
        {
            if (!Regex.IsMatch(piece.File, @"^\w[\w.-]*$") || !Regex.IsMatch(piece.Sha256, "^[0-9a-f]{64}$"))
                throw new InvalidDataException("desktop.json names a file it should not");
        }
        if (!Regex.IsMatch(news.Runtime.Id, "^[0-9a-f]+$")) throw new InvalidDataException("unknown runtime");
    }

    /// <summary>What has to be fetched for a release.</summary>
    public static List<Piece> Missing(News news)
    {
        var next = new Installed().Next(news);
        var pieces = new List<Piece>();
        if (!File.Exists(Path.Combine(next.RuntimeDir, "node.exe"))) pieces.Add(news.Runtime);
        if (!Directory.Exists(next.AppDir)) pieces.Add(news.App);
        return pieces;
    }

    /// <summary>Fetches a file and returns where it lies. Goes on where an earlier attempt has stopped.</summary>
    public static string Fetch(News news, Piece piece, Action<long> progress, CancellationToken stop)
    {
        Directory.CreateDirectory(Places.Downloads);
        var file = Path.Combine(Places.Downloads, piece.Sha256 + ".teil");
        for (var attempt = 1; ; attempt++)
        {
            stop.ThrowIfCancellationRequested();
            try
            {
                Receive(news.Base + piece.File, file, piece.Size, progress, stop);
                if (HashOf(file) == piece.Sha256) return file;
                File.Delete(file);
                throw new Trouble("Eine Datei kam beschädigt an.");
            }
            catch (Exception error)
            {
                if (error is OperationCanceledException || IsFull(error)) throw;
                Log.Note(piece.File + ", Versuch " + attempt + ": " + error.Message);
                if (attempt == 3)
                    throw new Trouble(error is Trouble ? error.Message : "Die Verbindung zu GitHub klappt nicht.", error);
            }
            stop.WaitHandle.WaitOne(attempt * 1500);
        }
    }

    static void Receive(string url, string file, long size, Action<long> progress, CancellationToken stop)
    {
        var have = File.Exists(file) ? new FileInfo(file).Length : 0;
        if (have > size)
        {
            File.Delete(file);
            have = 0;
        }
        if (have == size) return;
        var request = Ask(url, 20000);
        if (have > 0) request.AddRange(have);
        using (stop.Register(request.Abort))
        using (var response = (HttpWebResponse)request.GetResponse())
        using (var source = response.GetResponseStream())
        {
            if (response.StatusCode != HttpStatusCode.PartialContent) have = 0;
            using (var target = new FileStream(file, have > 0 ? FileMode.Append : FileMode.Create))
            {
                var buffer = new byte[81920];
                int read;
                while ((read = source.Read(buffer, 0, buffer.Length)) > 0)
                {
                    stop.ThrowIfCancellationRequested();
                    target.Write(buffer, 0, read);
                    have += read;
                    // More than announced can only be wrong, and must not fill the disk.
                    if (have > size) throw new InvalidDataException("the file is longer than announced");
                    progress(have);
                }
            }
        }
        if (have != size) throw new IOException("the connection was cut");
    }

    static string HashOf(string file)
    {
        using (var stream = File.OpenRead(file))
        using (var sha = SHA256.Create()) return Places.Hex(sha.ComputeHash(stream));
    }

    /// <summary>Unpacks next to the target and gives it its name when it is complete.</summary>
    public static void Unpack(string archive, string target, Action<double> progress, CancellationToken stop)
    {
        var part = target + ".teil";
        if (Directory.Exists(part)) Directory.Delete(part, true);
        var root = Directory.CreateDirectory(part).FullName + Path.DirectorySeparatorChar;
        using (var zip = ZipFile.OpenRead(archive))
        {
            var done = 0;
            foreach (var entry in zip.Entries)
            {
                stop.ThrowIfCancellationRequested();
                var path = Path.GetFullPath(Path.Combine(root, entry.FullName));
                if (!path.StartsWith(root, StringComparison.OrdinalIgnoreCase))
                    throw new InvalidDataException("the archive leads out of its folder");
                if (entry.FullName.EndsWith("/", StringComparison.Ordinal)) Directory.CreateDirectory(path);
                else
                {
                    Directory.CreateDirectory(Path.GetDirectoryName(path));
                    entry.ExtractToFile(path, true);
                }
                progress(++done / (double)zip.Entries.Count);
            }
        }
        // A virus scanner may still be looking at the new files.
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                Directory.Move(part, target);
                return;
            }
            catch (IOException)
            {
                if (attempt == 20) throw;
            }
            catch (UnauthorizedAccessException)
            {
                if (attempt == 20) throw;
            }
            Thread.Sleep(250);
        }
    }

    /// <summary>Everything but the version in use, and what has been loaded of one that is still to come.</summary>
    public static void Clean(Installed installed, bool isUpToDate)
    {
        if (isUpToDate) Files.Drop(Places.Downloads);
        if (!Directory.Exists(Places.Versions)) return;
        foreach (var dir in Directory.GetDirectories(Places.Versions).Where(dir => dir != installed.RuntimeDir)) Files.Drop(dir);
        foreach (var dir in Directory.GetDirectories(installed.RuntimeDir))
        {
            if (dir != installed.AppDir && Path.GetFileName(dir) != "node_modules") Files.Drop(dir);
        }
    }

    /// <summary>Puts a newer launcher in place. It runs from the next start on.</summary>
    public static void RenewLauncher(News news, string ownId)
    {
        if (news.Launcher.Id == ownId || File.Exists(Places.OldExe)) return;
        var file = Fetch(news, news.Launcher, _ => { }, CancellationToken.None);
        // Windows allows to rename a program that runs, but not to overwrite it.
        File.Move(Places.Exe, Places.OldExe);
        try
        {
            File.Move(file, Places.Exe);
        }
        catch (Exception)
        {
            File.Move(Places.OldExe, Places.Exe);
            throw;
        }
        Log.Note("Neuer Launcher für den nächsten Start: " + news.Launcher.Id);
    }

    public static bool IsFull(Exception error)
    {
        const int DiskFull = unchecked((int)0x80070070), HandleDiskFull = unchecked((int)0x80070027);
        return error is IOException && (error.HResult == DiskFull || error.HResult == HandleDiskFull);
    }
}

/// <summary>The databases from before an update, for the case that the new version does not start.</summary>
static class Before
{
    /// <summary>Not a fixed value, because the collection can move while the program runs.</summary>
    static string Marker { get { return Path.Combine(Places.Before, "version.txt"); } }
    static readonly string[] Names =
    {
        "app.db", "app.db-wal", "catalog.db", "catalog.db-wal",
    };
    static readonly string[] Leftovers = { "app.db-shm", "catalog.db-shm" };

    /// <summary>
    /// Call it right before the new version starts. From then on the copy counts: whatever ends the attempt, the next
    /// start goes back to it, unless Installed names the new version by then.
    /// </summary>
    public static void Keep(string version)
    {
        Forget();
        Directory.CreateDirectory(Places.Before);
        foreach (var name in Names)
        {
            var file = Path.Combine(Places.Data, name);
            if (File.Exists(file)) Files.Copy(file, Path.Combine(Places.Before, name));
        }
        Files.WriteText(Marker + ".neu", version);
        File.Move(Marker + ".neu", Marker);
    }

    /// <summary>Takes the copy back when an attempt has not come to an end. The server must not run.</summary>
    public static void Settle(Installed installed)
    {
        if (!File.Exists(Marker))
        {
            Forget();
            return;
        }
        if (File.ReadAllText(Marker) != installed.Version)
        {
            Log.Note("Das Update hat nicht geklappt, die Sammlung ist wieder auf dem Stand von vorher.");
            foreach (var name in Names.Concat(Leftovers)) File.Delete(Path.Combine(Places.Data, name));
            foreach (var name in Names)
            {
                var copy = Path.Combine(Places.Before, name);
                if (File.Exists(copy)) Files.Copy(copy, Path.Combine(Places.Data, name));
            }
        }
        // The marker first: a copy without it is never used.
        File.Delete(Marker);
        Forget();
    }

    static void Forget()
    {
        if (File.Exists(Marker)) File.Delete(Marker);
        if (Directory.Exists(Places.Before)) Files.Drop(Places.Before);
    }
}
