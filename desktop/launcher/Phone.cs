using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Threading.Tasks;

/// <summary>
/// Lets phones in the home network reach the server, which itself only listens on this computer. The address of a
/// computer changes now and then, so the listeners follow it.
/// </summary>
class Phone
{
    readonly Dictionary<IPAddress, TcpListener> listeners = new Dictionary<IPAddress, TcpListener>();
    readonly int port;

    public bool IsOn { get; private set; }
    /// <summary>What the phone has to open right now, null while there is no network.</summary>
    public string Url { get; private set; }

    public Phone(int port)
    {
        this.port = port;
    }

    public void Turn(bool on)
    {
        IsOn = on;
        Follow();
    }

    /// <summary>Compares with the network as it is now. True when something has changed.</summary>
    public bool Follow()
    {
        var wanted = IsOn ? Addresses() : new List<IPAddress>();
        foreach (var gone in listeners.Keys.Except(wanted).ToList())
        {
            listeners[gone].Stop();
            listeners.Remove(gone);
        }
        foreach (var address in wanted.Except(listeners.Keys).ToList())
        {
            var listener = new TcpListener(address, port);
            try
            {
                listener.Start();
            }
            catch (SocketException error)
            {
                Log.Note("Kein Zugang über " + address + ": " + error.Message);
                continue;
            }
            listeners.Add(address, listener);
            Accept(listener);
        }
        var best = wanted.FirstOrDefault(listeners.ContainsKey);
        var url = best == null ? null : "http://" + best + ":" + port + "/";
        if (url == Url) return false;
        Url = url;
        Log.Note(url == null ? "Kein Zugang fürs Handy" : "Zugang fürs Handy: " + url);
        return true;
    }

    /// <summary>Private addresses of networks that lead to a router, the most likely one first.</summary>
    static List<IPAddress> Addresses()
    {
        // Only for tests, where the network of the computer cannot be changed.
        var pretended = Places.Test == null ? null : Path.Combine(Places.Test, "adressen.txt");
        if (pretended != null && File.Exists(pretended)) return File.ReadAllLines(pretended).Select(IPAddress.Parse).ToList();
        var found = new List<KeyValuePair<int, IPAddress>>();
        foreach (var card in NetworkInterface.GetAllNetworkInterfaces())
        {
            if (card.OperationalStatus != OperationalStatus.Up) continue;
            if (card.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
            var properties = card.GetIPProperties();
            var hasRouter = properties.GatewayAddresses.Any(gateway =>
                gateway.Address.AddressFamily == AddressFamily.InterNetwork && !gateway.Address.Equals(IPAddress.Any));
            if (!hasRouter) continue;
            var text = (card.Name + " " + card.Description).ToLowerInvariant();
            var isVirtual = new[] { "virtual", "vpn", "tap-", "tunnel", "wireguard", "tailscale", "zerotier", "docker", "wsl" }
                .Any(text.Contains);
            var isNetwork = card.NetworkInterfaceType == NetworkInterfaceType.Wireless80211
                || card.NetworkInterfaceType == NetworkInterfaceType.Ethernet
                || card.NetworkInterfaceType == NetworkInterfaceType.GigabitEthernet;
            var rank = (isVirtual ? 2 : 0) + (isNetwork ? 0 : 1);
            found.AddRange(properties.UnicastAddresses
                .Where(one => IsPrivate(one.Address))
                .Select(one => new KeyValuePair<int, IPAddress>(rank, one.Address)));
        }
        if (found.Count == 0) return new List<IPAddress>();
        var best = found.Min(one => one.Key);
        return found.Where(one => one.Key == best).Select(one => one.Value).Distinct().ToList();
    }

    static bool IsPrivate(IPAddress address)
    {
        if (address.AddressFamily != AddressFamily.InterNetwork) return false;
        var part = address.GetAddressBytes();
        return part[0] == 10 || (part[0] == 172 && part[1] >= 16 && part[1] < 32) || (part[0] == 192 && part[1] == 168);
    }

    async void Accept(TcpListener listener)
    {
        while (true)
        {
            TcpClient client;
            try
            {
                client = await listener.AcceptTcpClientAsync().ConfigureAwait(false);
            }
            catch (ObjectDisposedException)
            {
                return;
            }
            catch (InvalidOperationException)
            {
                return;
            }
            catch (SocketException)
            {
                // The caller has gone again, or the listener has been stopped. The next round tells which.
                if (!listener.Server.IsBound) return;
                continue;
            }
            Pass(client);
        }
    }

    /// <summary>Hands everything on as it is, in both directions.</summary>
    async void Pass(TcpClient client)
    {
        using (client)
        using (var server = new TcpClient())
        {
            try
            {
                client.NoDelay = true;
                server.NoDelay = true;
                await server.ConnectAsync(IPAddress.Loopback, port).ConfigureAwait(false);
                var there = Copy(client, server);
                var back = Copy(server, client);
                // Once the server has said everything, nobody waits for the phone any more.
                await back.ConfigureAwait(false);
                client.Close();
                await there.ConfigureAwait(false);
            }
            catch (Exception)
            {
                // A phone that leaves in the middle is nothing to report.
            }
        }
    }

    static async Task Copy(TcpClient from, TcpClient to)
    {
        try
        {
            await from.GetStream().CopyToAsync(to.GetStream()).ConfigureAwait(false);
            to.Client.Shutdown(SocketShutdown.Send);
        }
        catch (IOException)
        {
            from.Close();
            to.Close();
        }
        catch (ObjectDisposedException) { }
        catch (InvalidOperationException) { }
        catch (SocketException) { }
    }
}
