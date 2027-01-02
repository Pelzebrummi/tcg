using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Web.Script.Serialization;
using System.Windows.Forms;

/// <summary>The folders the owner has chosen. Lies in the one place that never moves.</summary>
class Folders
{
    public string Program { get; set; }
    public string Data { get; set; }
    /// <summary>A collection has been started there. If it is missing later, its drive is, and nothing may begin anew.</summary>
    public bool IsUsed { get; set; }

    public static Folders Load()
    {
        var folders = new Folders();
        try
        {
            if (File.Exists(Places.Folders))
                folders = new JavaScriptSerializer().Deserialize<Folders>(File.ReadAllText(Places.Folders)) ?? folders;
        }
        catch (Exception error)
        {
            // Going on with the usual folders would show an empty collection.
            throw new Trouble("Die Datei, in der steht, wo deine Sammlung liegt, lässt sich nicht lesen: " + Places.Folders, error);
        }
        if (string.IsNullOrEmpty(folders.Program)) folders.Program = Places.DefaultProgram;
        if (string.IsNullOrEmpty(folders.Data)) folders.Data = Places.DefaultData;
        return folders;
    }

    public void Save()
    {
        Files.Write(Places.Folders, this);
    }

    public static bool HasCollection(string dir)
    {
        return File.Exists(Path.Combine(dir, "app.db")) && !File.Exists(Path.Combine(dir, Move.Marker));
    }

    /// <summary>The folder Kartei gets when the owner picks this one. Anything that cannot work is refused with the reason.</summary>
    public static string ForProgram(string picked, string data)
    {
        var dir = Own(picked, one => File.Exists(Path.Combine(one, "Kartei.exe")));
        Refuse(dir, data);
        TryOut(dir, 500);
        return dir;
    }

    public static string ForData(string picked, string program)
    {
        var dir = Own(picked, one => File.Exists(Path.Combine(one, "app.db")) || File.Exists(Path.Combine(one, Move.Marker)));
        Refuse(dir, program);
        // The database counts on locks that shared folders do not keep, and on nobody else writing to its files.
        if (dir.StartsWith(@"\\", StringComparison.Ordinal) || new DriveInfo(Path.GetPathRoot(dir)).DriveType == DriveType.Network)
            throw new Trouble("Auf einem Netzlaufwerk kann die Sammlung kaputtgehen. Nimm einen Ordner auf diesem PC.");
        foreach (var name in new[] { "OneDrive", "OneDriveConsumer", "OneDriveCommercial" })
        {
            var cloud = Environment.GetEnvironmentVariable(name);
            if (!string.IsNullOrEmpty(cloud) && IsInside(dir, cloud))
                throw new Trouble("Dieser Ordner wird mit OneDrive abgeglichen, dabei kann die Sammlung kaputtgehen. Nimm einen anderen.");
        }
        TryOut(dir, 2000);
        return dir;
    }

    /// <summary>A folder nobody else uses: the picked one if it is empty or already Kartei's, otherwise one inside it.</summary>
    static string Own(string picked, Func<string, bool> isOurs)
    {
        var dir = Path.GetFullPath(picked);
        if (Path.GetPathRoot(dir) != dir) dir = dir.TrimEnd('\\');
        if (Path.GetPathRoot(dir) != dir && (IsFree(dir) || isOurs(dir))) return dir;
        dir = Path.Combine(dir, "Kartei");
        if (IsFree(dir) || isOurs(dir)) return dir;
        throw new Trouble("Im Ordner " + dir + " liegt schon etwas anderes. Nimm einen leeren.");
    }

    static bool IsFree(string dir)
    {
        if (File.Exists(dir)) return false;
        try
        {
            return !Directory.Exists(dir) || !Directory.EnumerateFileSystemEntries(dir).Any();
        }
        catch (UnauthorizedAccessException)
        {
            throw NotAllowed();
        }
    }

    static Trouble NotAllowed()
    {
        return new Trouble("In diesem Ordner darf Kartei nicht schreiben. Nimm einen anderen.");
    }

    public static bool IsInside(string dir, string other)
    {
        Func<string, string> full = one => Path.GetFullPath(one).TrimEnd('\\') + "\\";
        return full(dir).StartsWith(full(other), StringComparison.OrdinalIgnoreCase);
    }

    static void Refuse(string dir, string other)
    {
        if (IsInside(dir, other) || IsInside(other, dir))
            throw new Trouble("Programm und Sammlung brauchen zwei getrennte Ordner.");
        // Nothing may come between the files that tell where everything is.
        if (IsInside(Places.Home, dir)) throw new Trouble("Diesen Ordner braucht Kartei selbst. Nimm einen anderen.");
    }

    static void TryOut(string dir, int megabytes)
    {
        try
        {
            // Nothing stays behind in a folder that is only looked at.
            var isNew = !Directory.Exists(dir);
            Directory.CreateDirectory(dir);
            var probe = Path.Combine(dir, "probe-" + Guid.NewGuid().ToString("N"));
            File.WriteAllText(probe, "Kartei");
            File.Delete(probe);
            if (isNew) Directory.Delete(dir);
            if (new DriveInfo(Path.GetPathRoot(dir)).AvailableFreeSpace < megabytes * 1000000L)
                throw new Trouble("Auf diesem Laufwerk ist zu wenig Platz frei.");
        }
        catch (UnauthorizedAccessException)
        {
            throw NotAllowed();
        }
        catch (IOException error)
        {
            throw new Trouble("Dieser Ordner lässt sich nicht benutzen. Nimm einen anderen.", error);
        }
        catch (ArgumentException error)
        {
            throw new Trouble("Dieser Ordner lässt sich nicht benutzen. Nimm einen anderen.", error);
        }
    }

    /// <summary>Lets the owner pick a folder in the usual window of Windows. Null when they close it.</summary>
    public static string Pick(IWin32Window owner, string title, string current)
    {
        // Only for tests, which cannot use windows that are not web pages.
        var pretended = Places.Test == null ? null : Path.Combine(Places.Test, "ordnerwahl.txt");
        if (pretended != null && File.Exists(pretended)) return File.ReadAllText(pretended);

        var dialog = (IFileOpenDialog)new FileOpenDialog();
        try
        {
            const uint PickFolders = 0x20, FileSystemOnly = 0x40;
            uint options;
            dialog.GetOptions(out options);
            dialog.SetOptions(options | PickFolders | FileSystemOnly);
            dialog.SetTitle(title);
            dialog.SetOkButtonLabel("Auswählen");
            var start = current;
            while (start != null && !Directory.Exists(start)) start = Path.GetDirectoryName(start);
            if (start != null)
            {
                var kind = typeof(IShellItem).GUID;
                IShellItem item;
                if (SHCreateItemFromParsingName(start, IntPtr.Zero, ref kind, out item) == 0) dialog.SetFolder(item);
            }
            if (dialog.Show(owner.Handle) != 0) return null;
            IShellItem chosen;
            dialog.GetResult(out chosen);
            string path;
            chosen.GetDisplayName(0x80058000, out path);
            return path;
        }
        finally
        {
            Marshal.ReleaseComObject(dialog);
        }
    }

    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    static extern int SHCreateItemFromParsingName(string path, IntPtr context, ref Guid kind, out IShellItem item);

    [ComImport, Guid("DC1C5A9C-E88A-4dde-A5A1-60F82A20AEF7")]
    class FileOpenDialog { }

    [ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IShellItem
    {
        void BindToHandler(IntPtr context, ref Guid handler, ref Guid kind, out IntPtr result);
        void GetParent(out IShellItem parent);
        void GetDisplayName(uint form, [MarshalAs(UnmanagedType.LPWStr)] out string name);
        void GetAttributes(uint mask, out uint attributes);
        void Compare(IShellItem other, uint hint, out int order);
    }

    // The order of the methods is that of shobjidl.h. Those nobody calls only keep their place.
    [ComImport, Guid("d57c7288-d4ad-4768-be02-9d969532d960"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IFileOpenDialog
    {
        [PreserveSig] int Show(IntPtr owner);
        void SetFileTypes(uint count, IntPtr types);
        void SetFileTypeIndex(uint index);
        void GetFileTypeIndex(out uint index);
        void Advise(IntPtr events, out uint cookie);
        void Unadvise(uint cookie);
        void SetOptions(uint options);
        void GetOptions(out uint options);
        void SetDefaultFolder(IShellItem item);
        void SetFolder(IShellItem item);
        void GetFolder(out IShellItem item);
        void GetCurrentSelection(out IShellItem item);
        void SetFileName([MarshalAs(UnmanagedType.LPWStr)] string name);
        void GetFileName([MarshalAs(UnmanagedType.LPWStr)] out string name);
        void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string title);
        void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string text);
        void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string label);
        void GetResult(out IShellItem item);
    }
}

/// <summary>Brings the collection into another folder. The old one stays complete until Kartei runs with the new one.</summary>
class Move
{
    /// <summary>
    /// Lies in a folder as long as the copy in it is not complete, and names every file that belongs to the copy. Nothing
    /// else in the folder is ever deleted.
    /// </summary>
    public const string Marker = "umzug-nicht-fertig.txt";
    /// <summary>A server that was tried with the copy leaves these next to it.</summary>
    static readonly string[] Leftovers = { "app.db-wal", "app.db-shm", "catalog.db-wal", "catalog.db-shm" };

    readonly string from, to;
    List<string> files = new List<string>();
    bool hasBegun;

    public Move(string from, string to)
    {
        this.from = from;
        this.to = to;
    }

    /// <summary>The server must not run.</summary>
    public void Copy(Action<long, long> progress)
    {
        ClearUnfinished(to);
        files = Directory.EnumerateFiles(from, "*", SearchOption.AllDirectories)
            .Select(file => file.Substring(from.Length).TrimStart('\\')).ToList();
        if (files.Any(name => File.Exists(Path.Combine(to, name)))) throw Occupied();
        var total = files.Sum(name => new FileInfo(Path.Combine(from, name)).Length);
        if (new DriveInfo(Path.GetPathRoot(to)).AvailableFreeSpace < total + 200000000)
            throw new Trouble("Auf dem neuen Laufwerk ist zu wenig Platz für die Sammlung.");
        Directory.CreateDirectory(to);
        Mark();
        hasBegun = true;
        long done = 0;
        foreach (var name in files)
        {
            var source = Path.Combine(from, name);
            var target = Path.Combine(to, name);
            Directory.CreateDirectory(Path.GetDirectoryName(target));
            // What is in there can be loaded again, and waiting for the disk takes long with thousands of pictures.
            if (name.StartsWith("cache\\", StringComparison.Ordinal)) File.Copy(source, target);
            else Files.Copy(source, target);
            // Nobody has the time to compare thousands of pictures, but the collection itself must be right.
            var isRight = name.EndsWith(".db", StringComparison.Ordinal) || name.EndsWith("-wal", StringComparison.Ordinal)
                ? HashOf(source) == HashOf(target)
                : new FileInfo(source).Length == new FileInfo(target).Length;
            if (!isRight) throw new Trouble("Beim Kopieren ist eine Datei beschädigt worden.");
            done += new FileInfo(source).Length;
            progress(done, total);
        }
        // Once more as a whole. After this the server runs there, and moves photos by itself.
        var missing = files.FirstOrDefault(name => !File.Exists(Path.Combine(to, name)));
        if (missing != null) throw new Trouble("Beim Kopieren ist eine Datei verschwunden: " + missing);
        File.Delete(Path.Combine(to, Marker));
        if (!Folders.HasCollection(to)) throw new Trouble("Die Sammlung ist nicht im neuen Ordner angekommen.");
    }

    public static Trouble Occupied()
    {
        return new Trouble("In dem Ordner liegt inzwischen etwas anderes.");
    }

    void Mark()
    {
        Files.WriteText(Path.Combine(to, Marker), string.Join("\n", files.Concat(Leftovers)));
    }

    static string HashOf(string file)
    {
        using (var stream = File.OpenRead(file))
        using (var sha = SHA256.Create()) return Places.Hex(sha.ComputeHash(stream));
    }

    /// <summary>The copy is not needed after all.</summary>
    public void TakeBack()
    {
        if (!hasBegun) return;
        // First this, so that the rest never looks like a collection.
        Mark();
        ClearUnfinished(to);
    }

    /// <summary>Removes what an interrupted move has left, before anything else may use the folder.</summary>
    public static void ClearUnfinished(string dir)
    {
        var marker = Path.Combine(dir, Marker);
        if (!File.Exists(marker)) return;
        foreach (var name in File.ReadAllLines(marker).Where(name => name != ""))
        {
            var file = Path.Combine(dir, name);
            if (Folders.IsInside(file, dir)) File.Delete(file);
        }
        foreach (var inner in Directory.GetDirectories(dir)) DropEmpty(inner);
        File.Delete(marker);
    }

    /// <summary>Removes exactly what was copied. Anything else in the old folder is not ours to delete.</summary>
    public void DropOld()
    {
        if (!Folders.HasCollection(to)) return;
        // The collection last: until then the old folder would still do.
        foreach (var name in files.OrderBy(name => name == "app.db")) Files.Drop(Path.Combine(from, name));
        DropEmpty(from);
    }

    static void DropEmpty(string dir)
    {
        try
        {
            foreach (var inner in Directory.GetDirectories(dir)) DropEmpty(inner);
            if (!Directory.EnumerateFileSystemEntries(dir).Any()) Directory.Delete(dir);
        }
        catch (Exception error)
        {
            Log.Note("Leerer Ordner bleibt: " + error.Message);
        }
    }
}
