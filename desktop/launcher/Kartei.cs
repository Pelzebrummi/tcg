using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

/// <summary>What happens between the double click and the closed window. Runs on the thread of the windows.</summary>
class Kartei : ApplicationContext
{
    const string Ready = "Kartei ist bereit";

    readonly string launcherId;
    readonly Settings settings = Files.Read<Settings>(Places.Settings);
    readonly LauncherWindow launcher = new LauncherWindow();
    /// <summary>The network changes without telling everybody, so it is looked at every few seconds.</summary>
    readonly System.Windows.Forms.Timer network = new System.Windows.Forms.Timer { Interval = 3000 };
    readonly SynchronizationContext ui;

    Installed installed = new Installed();
    Server server;
    Phone phone;
    AppWindow app;
    CancellationTokenSource stop = new CancellationTokenSource();
    bool hasFailedUpdate, isEnding, isPhoneShown;
    string phoneHint;

    public Kartei(string launcherId)
    {
        this.launcherId = launcherId;
        ui = SynchronizationContext.Current ?? new WindowsFormsSynchronizationContext();
        launcher.Clicked += OnClick;
        launcher.FormClosing += OnLauncherClosing;
        network.Tick += (_, __) =>
        {
            if (phone != null && phone.Follow() && isPhoneShown) PresentPhone();
        };
        launcher.Show();
        Begin();
    }

    // ---- the way to a running Kartei

    async void Begin()
    {
        try
        {
            launcher.Present(Steps("Kartei startet", "", "", Step("Nach Updates sehen", "", 0), Step("Kartei starten", "", 0)));
            await launcher.LoadCard();
            await Advance();
        }
        catch (Exception error)
        {
            Fail(error);
        }
    }

    async Task Advance()
    {
        stop = new CancellationTokenSource();
        // What an interrupted attempt has left is put in order before anything starts.
        await Task.Run(() =>
        {
            installed = Files.Read<Installed>(Places.Installed);
            Before.Settle(installed);
        });
        var isFirst = !installed.IsComplete;
        // Without an installation there is nothing to fall back on, so it may take longer.
        var news = await Task.Run(() => Updater.Look(isFirst ? 20000 : 5000));
        if (isEnding) return;
        if (isFirst)
        {
            if (news == null)
                throw new Trouble("Kartei erreicht GitHub nicht, und von dort kommt das Programm. Prüfe deine Internetverbindung.");
            await Install(news);
        }
        else if (news != null && news.Version != installed.Version && news.Version != installed.Bad)
        {
            await Update(news);
        }
        if (isEnding) return;
        if (server == null) await StartInstalled();
        if (isEnding) return;
        await Task.Run(() => Setup.Register(installed, isFirst));
        if (isFirst || !settings.OpensAtOnce) PresentReady();
        else await OpenApp();
        // Last, because nobody waits for it.
        Tidy(news);
    }

    async void Tidy(News news)
    {
        try
        {
            await Task.Run(() =>
            {
                Updater.Clean(installed);
                if (news != null) Updater.RenewLauncher(news, launcherId);
            });
        }
        catch (Exception error)
        {
            Log.Note("Beim Aufräumen: " + error.Message);
        }
    }

    async Task Install(News news)
    {
        const string Title = "Kartei wird eingerichtet";
        const string Note = "So viel wird nur beim ersten Mal geladen. Du kannst den PC dabei weiter benutzen.";
        Action<object, object, object> show = (load, unpack, start) =>
            launcher.Present(Steps(Title, Note, "cancel", load, unpack, start));
        await Fetch(news, (load, unpack) => show(
            Step("Programm laden", load.Value, load.Key), Step("Auspacken", unpack.Value, unpack.Key), Step("Kartei starten", "wartet", 0)));
        show(Step("Programm laden", "fertig", 1), Step("Auspacken", "fertig", 1), Step("Kartei starten", "läuft", 0.3));
        var next = installed.Next(news);
        if (!await TryStart(next))
            throw new Trouble("Das Programm ist da, startet aber nicht. Vielleicht hält ein Virenschutz es auf.");
        Commit(next);
    }

    /// <summary>Leads to the new version, or back to the old one with the collection from before.</summary>
    async Task Update(News news)
    {
        var old = installed;
        var note = string.IsNullOrWhiteSpace(news.Notes) ? "" : "Neu: " + news.Notes.Trim().TrimEnd('.') + ".";
        Action<object, object, object> show = (load, keep, start) =>
            launcher.Present(Steps("Kartei wird aktualisiert", note, "later", load, keep, start));
        try
        {
            await Fetch(news, (load, unpack) => show(
                Step("Neue Version laden", load.Value, load.Key), Step("Sammlung sichern", "wartet", 0), Step("Kartei starten", "wartet", 0)));
            stop.Token.ThrowIfCancellationRequested();
            show(Step("Neue Version laden", "fertig", 1), Step("Sammlung sichern", "läuft", 0.3), Step("Kartei starten", "wartet", 0));
            await Task.Run(() => Before.Keep(news.Version));
        }
        catch (Exception error)
        {
            // The old version is as it was and starts instead.
            if (!(error is OperationCanceledException)) Log.Note("Kein Update: " + error.Message);
            hasFailedUpdate = !(error is OperationCanceledException);
            return;
        }
        if (isEnding) return;
        // From here on there is no "Später" any more.
        launcher.Present(Steps("Kartei wird aktualisiert", note, "",
            Step("Neue Version laden", "fertig", 1), Step("Sammlung sichern", "fertig", 1), Step("Kartei starten", "läuft", 0.3)));
        var next = old.Next(news);
        if (await TryStart(next))
        {
            Commit(next);
            return;
        }
        if (isEnding) return;
        hasFailedUpdate = true;
        old.Bad = news.Version;
        await Task.Run(() =>
        {
            Before.Settle(old);
            Files.Write(Places.Installed, old);
        });
    }

    void Commit(Installed next)
    {
        installed = next;
        Files.Write(Places.Installed, next);
        Before.Settle(next);
    }

    /// <summary>The callback gets share and words for loading and for unpacking.</summary>
    async Task Fetch(News news, Action<KeyValuePair<double, string>, KeyValuePair<double, string>> show)
    {
        var token = stop.Token;
        var pieces = Updater.Missing(news);
        var total = Math.Max(1, pieces.Sum(piece => piece.Size));
        var waiting = new KeyValuePair<double, string>(0, "wartet");
        var done = new KeyValuePair<double, string>(1, "fertig");
        var last = Stopwatch.StartNew();
        Action<Action> report = action =>
        {
            if (last.ElapsedMilliseconds < 80) return;
            last.Restart();
            ui.Post(_ => { if (!token.IsCancellationRequested) action(); }, null);
        };
        show(new KeyValuePair<double, string>(0, "beginnt"), waiting);
        await Task.Run(() =>
        {
            long before = 0;
            var files = new List<string>();
            foreach (var piece in pieces)
            {
                files.Add(Updater.Fetch(news, piece, have =>
                {
                    var all = before + have;
                    report(() => show(new KeyValuePair<double, string>(all / (double)total, Mega(all) + " von " + Mega(total) + " MB"), waiting));
                }, token));
                before += piece.Size;
            }
            var next = new Installed().Next(news);
            for (var i = 0; i < pieces.Count; i++)
            {
                var index = i;
                var target = pieces[i] == news.Runtime ? next.RuntimeDir : next.AppDir;
                Updater.Unpack(files[i], target, share => report(() =>
                    show(done, new KeyValuePair<double, string>((index + share) / pieces.Count, (int)(100 * (index + share) / pieces.Count) + " %"))), token);
            }
        });
        // Reports that are still on their way would paint over what comes next.
        await Task.Yield();
    }

    static string Mega(long bytes)
    {
        return Math.Ceiling(bytes / 1e6).ToString("0");
    }

    /// <summary>Starts a version nobody has used here yet. False when it does not get going.</summary>
    async Task<bool> TryStart(Installed next)
    {
        try
        {
            await Launch(next);
            var started = server;
            if (await Task.Run(() => started.WaitUntilReady(next.Version, true))) return true;
            Log.Note(next.Version + " ist nicht gestartet.");
        }
        catch (Exception error)
        {
            Log.Note(next.Version + " ist nicht gestartet: " + error.Message);
        }
        await StopServer();
        return false;
    }

    async Task StartInstalled()
    {
        launcher.Present(Steps("Kartei startet", "", "", Step("Nach Updates sehen", "fertig", 1), Step("Kartei starten", "läuft", 0.3)));
        await Launch(installed);
        var started = server;
        if (await Task.Run(() => started.WaitUntilReady(installed.Version, false))) return;
        await StopServer();
        throw new Trouble("Kartei ist nicht gestartet. Deine Sammlung ist unverändert.");
    }

    async Task Launch(Installed version)
    {
        var port = await Task.Run(() => Server.FreePort(settings.Port));
        if (port != settings.Port)
        {
            settings.Port = port;
            settings.Save();
        }
        server = await Task.Run(() => Server.Start(version, port));
        phone = new Phone(port);
        server.Died += () => ui.Post(_ => OnDied(), null);
    }

    async Task StopServer()
    {
        if (phone != null) phone.Turn(false);
        network.Stop();
        var running = server;
        server = null;
        if (running != null) await Task.Run(() => running.Stop());
    }

    /// <summary>During the start the waiting method notices by itself.</summary>
    void OnDied()
    {
        if (isEnding || app == null) return;
        Fail(new Trouble("Kartei ist unerwartet stehen geblieben. Deine Sammlung ist gespeichert."));
    }

    async Task OpenApp()
    {
        if (app == null)
        {
            var window = new AppWindow(server.Address, settings);
            window.PhoneWanted += PresentPhone;
            window.FormClosing += OnAppClosing;
            app = window;
            // The page is there before the window is, so nothing flashes.
            window.Opacity = 0;
            window.Show();
            await window.Open();
            if (isEnding) return;
            window.Opacity = 1;
            if (settings.Phone) await AllowPhone(true);
        }
        isPhoneShown = false;
        app.ComeForward();
        launcher.Hide();
    }

    // ---- what the card says

    static object Step(string name, string value, double share)
    {
        return new { name, value, share };
    }

    static object Steps(string title, string note, string button, params object[] rows)
    {
        var buttons = button == "" ? new object[0] : new object[] { Button(button == "later" ? "Später" : "Abbrechen", button, false) };
        return new { title, note, rows, buttons };
    }

    static object Button(string text, string action, bool primary)
    {
        return new { text, action, primary };
    }

    void PresentReady()
    {
        isPhoneShown = false;
        var copies = Directory.Exists(Path.Combine(Places.Data, "backups"))
            ? Directory.GetFiles(Path.Combine(Places.Data, "backups"), "*.db") : new string[0];
        var last = copies.Length == 0 ? "noch keine" : copies.Max(file => File.GetLastWriteTime(file)).ToString("d. MMMM yyyy", new System.Globalization.CultureInfo("de-DE"));
        launcher.Present(new
        {
            title = Ready,
            rows = new object[]
            {
                new { name = "Version", value = installed.Version.Split('+')[0] + (hasFailedUpdate ? ", Update hat nicht geklappt" : ", aktuell") },
                new { name = "Letzte Sicherung", value = last },
                new { name = "Handy", value = settings.Phone ? "erlaubt" : "verbinden", action = "phone" },
            },
            check = new { text = "Nächstes Mal gleich öffnen", action = "at-once", on = settings.OpensAtOnce },
            buttons = new[] { Button("Kartei öffnen", "open", true) },
        });
        launcher.ComeForward();
    }

    void PresentPhone()
    {
        isPhoneShown = true;
        var isOpen = app != null && app.Visible;
        var buttons = new List<object>();
        if (phone.IsOn) buttons.Add(Button("Nicht mehr erlauben", "phone-off", false));
        else buttons.Add(Button("Handy erlauben", "phone-on", true));
        if (!isOpen) buttons.Add(Button("Kartei öffnen", "open", phone.IsOn));
        launcher.Present(new
        {
            title = "Handy verbinden",
            phone = new { on = phone.IsOn, url = phone.Url, hint = phoneHint },
            note = app != null && !isOpen ? "Kartei läuft für dein Handy weiter, bis du dieses Fenster schließt." : "",
            back = isOpen ? "" : "back",
            buttons,
        });
        launcher.ComeForward();
    }

    void Fail(Exception error)
    {
        Log.Note(error.ToString());
        if (isEnding) return;
        var reason = error is Trouble ? error.Message
            : Updater.IsFull(error) ? "Auf der Festplatte ist zu wenig Platz. Kartei braucht etwa 2 GB."
            : "Windows meldet: " + error.Message;
        if (app != null) app.Hide();
        launcher.Present(new
        {
            title = "Das hat nicht geklappt",
            text = reason,
            buttons = new[] { Button("Protokoll ansehen", "log", false), Button("Noch einmal versuchen", "retry", true) },
        });
        launcher.ComeForward();
    }

    // ---- what the owner does

    async void OnClick(string action)
    {
        try
        {
            switch (action)
            {
                case "cancel":
                    End();
                    break;
                case "later":
                    stop.Cancel();
                    break;
                case "open":
                    await OpenApp();
                    break;
                case "back":
                    PresentReady();
                    break;
                case "phone":
                    PresentPhone();
                    break;
                case "phone-on":
                    await AllowPhone(true);
                    PresentPhone();
                    break;
                case "phone-off":
                    await AllowPhone(false);
                    PresentPhone();
                    break;
                case "at-once":
                    settings.OpensAtOnce = !settings.OpensAtOnce;
                    settings.Save();
                    PresentReady();
                    break;
                case "log":
                    if (File.Exists(Places.Log)) Process.Start("notepad.exe", "\"" + Places.Log + "\"");
                    break;
                case "retry":
                    await Restart();
                    break;
            }
        }
        catch (Exception error)
        {
            Fail(error);
        }
    }

    async Task Restart()
    {
        if (app != null)
        {
            app.FormClosing -= OnAppClosing;
            app.Close();
            app = null;
        }
        launcher.Present(Steps("Kartei startet", "", "", Step("Nach Updates sehen", "", 0), Step("Kartei starten", "", 0)));
        await StopServer();
        await Advance();
    }

    async Task AllowPhone(bool allow)
    {
        phoneHint = null;
        var running = server;
        if (allow && !await Task.Run(() => running.HasAccount()))
        {
            phoneHint = "Lege zuerst in Kartei dein Konto an. Sonst könnte das jeder in deinem WLAN tun.";
            allow = false;
        }
        phone.Turn(allow);
        network.Enabled = allow;
        // Without an account the wish stays as it was.
        if (phoneHint != null) return;
        settings.Phone = allow;
        settings.Save();
    }

    /// <summary>Kartei was started a second time.</summary>
    public void ShowAgain()
    {
        ui.Post(_ =>
        {
            if (app != null && app.Visible) app.ComeForward();
            else launcher.ComeForward();
        }, null);
    }

    void OnAppClosing(object sender, FormClosingEventArgs e)
    {
        if (isEnding) return;
        if (e.CloseReason == CloseReason.UserClosing)
        {
            e.Cancel = true;
            settings.Save();
            if (phone.IsOn)
            {
                app.Hide();
                PresentPhone();
                return;
            }
        }
        End(e.CloseReason != CloseReason.UserClosing);
    }

    void OnLauncherClosing(object sender, FormClosingEventArgs e)
    {
        if (isEnding) return;
        var isUser = e.CloseReason == CloseReason.UserClosing;
        e.Cancel = isUser;
        if (isUser && app != null && app.Visible)
        {
            isPhoneShown = false;
            launcher.Hide();
            return;
        }
        End(!isUser);
    }

    /// <summary>The windows go at once, and the server gets the time to finish. At the end of Windows nobody waits.</summary>
    async void End(bool isShutdown = false)
    {
        if (isEnding) return;
        isEnding = true;
        stop.Cancel();
        try
        {
            if (isShutdown)
            {
                if (server != null) server.Stop();
            }
            else
            {
                launcher.Hide();
                if (app != null) app.Hide();
                await StopServer();
            }
        }
        catch (Exception error)
        {
            Log.Note("Beim Beenden: " + error.Message);
        }
        ExitThread();
    }
}
