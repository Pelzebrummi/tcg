using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;

/// <summary>The Node process that is Kartei itself. It ends when its standard input does, see src/server/main.ts.</summary>
class Server
{
    readonly Process process;
    bool isWanted = true;

    public readonly int Port;
    /// <summary>Comes on another thread, and only when nobody has asked the server to end.</summary>
    public event Action Died;

    Server(Process process, int port)
    {
        this.process = process;
        Port = port;
    }

    public string Address
    {
        get { return "http://localhost:" + Port + "/"; }
    }

    /// <summary>The wanted port, or the next one nobody uses.</summary>
    public static int FreePort(int wanted)
    {
        // For a moment after the last Kartei its port may still be taken.
        for (var i = 0; i < 10 && !IsFree(wanted); i++) Thread.Sleep(200);
        for (var port = wanted; port < wanted + 100 && port <= 65535; port++)
        {
            if (IsFree(port)) return port;
        }
        throw new Trouble("Auf diesem PC ist kein Anschluss für Kartei frei. Starte den PC neu und versuche es noch einmal.");
    }

    /// <summary>On all addresses, because phones come in over another one than this computer.</summary>
    static bool IsFree(int port)
    {
        foreach (var address in new[] { IPAddress.Any, IPAddress.Loopback, IPAddress.IPv6Loopback })
        {
            try
            {
                using (var socket = new Socket(address.AddressFamily, SocketType.Stream, ProtocolType.Tcp))
                {
                    socket.ExclusiveAddressUse = true;
                    socket.Bind(new IPEndPoint(address, port));
                }
            }
            catch (SocketException error)
            {
                // A computer without IPv6 is fine.
                if (error.SocketErrorCode != SocketError.AddressFamilyNotSupported
                    && error.SocketErrorCode != SocketError.AddressNotAvailable) return false;
            }
        }
        return true;
    }

    public static Server Start(Installed version, int port)
    {
        Directory.CreateDirectory(Places.Data);
        var info = new ProcessStartInfo
        {
            FileName = Path.Combine(version.RuntimeDir, "node.exe"),
            Arguments = "\"" + Path.Combine(version.AppDir, "src", "server", "main.ts") + "\"",
            WorkingDirectory = version.AppDir,
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardOutputEncoding = Encoding.UTF8,
            StandardErrorEncoding = Encoding.UTF8,
        };
        // Somebody who develops with Node may have settings that do not fit.
        foreach (var name in new[] { "NODE_OPTIONS", "NODE_PATH", "KARTEI_WEB" }) info.EnvironmentVariables.Remove(name);
        info.EnvironmentVariables["KARTEI_DESKTOP"] = "1";
        info.EnvironmentVariables["KARTEI_DATA"] = Places.Data;
        info.EnvironmentVariables["KARTEI_LOG"] = Places.Log;
        info.EnvironmentVariables["KARTEI_PORT"] = port.ToString();
        info.EnvironmentVariables["KARTEI_BUILD"] = version.Build;

        var process = new Process { StartInfo = info, EnableRaisingEvents = true };
        var server = new Server(process, port);
        process.OutputDataReceived += (_, line) => { if (line.Data != null) Log.Write(line.Data); };
        process.ErrorDataReceived += (_, line) => { if (line.Data != null) Log.Write(line.Data); };
        process.Exited += (_, __) =>
        {
            var died = server.Died;
            if (server.isWanted && died != null) died();
        };
        Log.Note("Starte " + version.Version + " auf Port " + port);
        process.Start();
        process.BeginOutputReadLine();
        process.BeginErrorReadLine();
        return server;
    }

    /// <summary>
    /// Waits until Kartei answers. `mustWork` also refuses the page that only explains what is wrong with the data. True
    /// when it can be used.
    /// </summary>
    public bool WaitUntilReady(string version, bool mustWork)
    {
        // The first start of a version is slow, because Windows looks through all new files, and an update of the
        // database takes its time.
        var end = DateTime.UtcNow.AddMinutes(3);
        while (DateTime.UtcNow < end && !process.HasExited)
        {
            var answer = Get("api/health", 5000);
            if (answer.Key == 200 && answer.Value.Contains("\"" + version + "\"")) return true;
            if (answer.Key == 503) return !mustWork;
            Thread.Sleep(100);
        }
        return false;
    }

    /// <summary>The code it has ended with, or null while it runs.</summary>
    public int? Ended
    {
        get { return process.HasExited ? process.ExitCode : (int?)null; }
    }

    /// <summary>Whether somebody has an account. Until then everyone who gets in could create the first one.</summary>
    public bool HasAccount()
    {
        var answer = Get("api/session", 5000);
        return answer.Key == 200 && !answer.Value.Contains("\"setup\"");
    }

    KeyValuePair<int, string> Get(string path, int timeout)
    {
        try
        {
            var request = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + Port + "/" + path);
            request.Proxy = null;
            request.Timeout = timeout;
            request.ReadWriteTimeout = timeout;
            request.KeepAlive = false;
            using (var response = (HttpWebResponse)request.GetResponse()) return Read(response);
        }
        catch (WebException error)
        {
            var response = error.Response as HttpWebResponse;
            if (response == null) return new KeyValuePair<int, string>(0, "");
            using (response) return Read(response);
        }
        catch (IOException)
        {
            return new KeyValuePair<int, string>(0, "");
        }
    }

    static KeyValuePair<int, string> Read(HttpWebResponse response)
    {
        using (var reader = new StreamReader(response.GetResponseStream(), Encoding.UTF8))
            return new KeyValuePair<int, string>((int)response.StatusCode, reader.ReadToEnd());
    }

    /// <summary>Lets Kartei finish what it is writing. Takes up to ten seconds.</summary>
    public void Stop()
    {
        isWanted = false;
        try
        {
            process.StandardInput.Close();
            if (!process.WaitForExit(10000)) process.Kill();
            process.WaitForExit(2000);
        }
        catch (InvalidOperationException)
        {
            // It has already ended.
        }
        catch (IOException)
        {
            // So has the pipe.
        }
    }
}
