using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

/// <summary>There was a collection, and now its folder is gone or empty.</summary>
class MissingFolder : Trouble
{
    public MissingFolder() : base("Der Ordner der Sammlung fehlt.") { }
}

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
    /// <summary>The server has answered, and nobody is about to stop it.</summary>
    bool isUp;
    /// <summary>A click is still at work. Another one, like the second of a double click, must not get in between.</summary>
    bool isBusy;
    string phoneHint, folderHint;
    /// <summary>What the owner has picked and not confirmed yet.</summary>
    string nextProgram = Places.Program, nextData = Places.Data;

    /// <summary>The folders are chosen, and this program goes on from its own.</summary>
    public static bool IsChosen { get; private set; }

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
            if (Setup.IsInPlace) await Advance();
            else PresentSetup();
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
            // An empty folder here means a drive that is not plugged in. Starting anew would look like losing everything.
            if (Places.IsDataUsed && !Folders.HasCollection(Places.Data)) throw new MissingFolder();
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
        if (!Places.IsDataUsed) Places.Choose(Places.Program, Places.Data, true);
        await ResumePhone();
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
                Updater.Clean(installed, news == null || news.Version == installed.Version || news.Version == installed.Bad);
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
        for (var attempt = 1; ; attempt++)
        {
            await Launch(installed);
            var started = server;
            if (await Task.Run(() => started.WaitUntilReady(installed.Version, false))) return;
            var code = started.Ended;
            Log.Note("Kartei ist nicht gestartet, " + (code == null ? "es antwortet nicht." : "es hat sich mit " + code + " beendet."));
            await StopServer();
            // On a computer that is short of memory it can end for no reason of its own, and then works a moment later.
            if (isEnding || code == null || attempt == 2) break;
        }
        if (isEnding) return;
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
        isUp = false;
        if (phone != null) phone.Turn(false);
        network.Stop();
        var running = server;
        server = null;
        if (running != null) await Task.Run(() => running.Stop());
    }

    /// <summary>During the start the waiting method notices by itself.</summary>
    void OnDied()
    {
        if (isEnding || !isUp) return;
        isUp = false;
        Fail(new Trouble("Kartei ist unerwartet stehen geblieben. Deine Sammlung ist gespeichert."));
    }

    async Task OpenApp()
    {
        if (app == null)
        {
            var window = new AppWindow(server.Address, installed.Version, settings);
            window.PhoneWanted += PresentPhone;
            window.FoldersWanted += PresentFolders;
            window.FormClosing += OnAppClosing;
            app = window;
            // The page is there before the window is, so nothing flashes.
            window.Opacity = 0;
            window.Show();
            await window.Open();
            if (isEnding) return;
            window.Opacity = 1;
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
        launcher.Present(new
        {
            title = Ready,
            rows = new object[]
            {
                new { name = "Version", value = installed.Version.Split('+')[0] + (hasFailedUpdate ? ", Update hat nicht geklappt" : ", aktuell") },
                FolderRow("Sammlung", Places.Data, "folders"),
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

    // ---- where everything lies

    static object FolderRow(string name, string path, string action)
    {
        return new { name, path, action };
    }

    /// <summary>The first card of all. Who does not care goes on with one click.</summary>
    void PresentSetup()
    {
        launcher.Present(new
        {
            title = "Kartei einrichten",
            rows = new[] { FolderRow("Programm", nextProgram, "pick-program"), FolderRow("Sammlung", nextData, "pick-data") },
            hint = folderHint ?? (Folders.HasCollection(nextData) ? "Dort liegt schon eine Sammlung. Kartei benutzt sie weiter." : null),
            isWrong = folderHint != null,
            note = "Klicke auf einen Ordner, um ihn zu ändern. Zur Sammlung gehören auch Fotos und Sicherungen, mit der Zeit mehrere GB.",
            buttons = new[] { Button("Einrichten", "set-up", true) },
        });
    }

    void PresentFolders()
    {
        isPhoneShown = false;
        nextData = Places.Data;
        PresentFoldersWith(nextData);
    }

    void PresentFoldersWith(string data)
    {
        var isChanged = data != Places.Data;
        var isOpen = app != null && app.Visible;
        var isThere = isChanged && Folders.HasCollection(data);
        var isMissing = !Folders.HasCollection(Places.Data);
        var hint = folderHint
            ?? (!isChanged ? null
            : isThere ? "Dort liegt schon eine Sammlung. Kartei wechselt zu ihr, die jetzige bleibt in ihrem Ordner."
            : isMissing ? "Dort beginnt Kartei mit einer leeren Sammlung."
            : "Sammlung, Fotos und Sicherungen ziehen um. Kartei schließt sich dafür kurz.");
        var buttons = new List<object>();
        if (isChanged) buttons.Add(Button("Abbrechen", "folders-keep", false));
        else if (server == null) buttons.Add(Button("Noch einmal versuchen", "retry", true));
        if (isChanged) buttons.Add(Button(isThere ? "Wechseln" : isMissing ? "Neu beginnen" : "Umziehen", isMissing ? "folders-new" : "folders-move", true));
        launcher.Present(new
        {
            title = "Ordner",
            rows = new[] { FolderRow("Programm", Places.Program, null), FolderRow("Sammlung", data, "pick-new-data") },
            hint,
            isWrong = folderHint != null,
            note = isChanged ? "" : "Klicke auf den Ordner der Sammlung, um sie umzuziehen.",
            back = isOpen || isChanged || server == null ? "" : "back",
            buttons,
        });
        launcher.ComeForward();
    }

    void Pick(string what)
    {
        folderHint = null;
        try
        {
            var picked = Folders.Pick(launcher, what == "program" ? "Ordner für das Programm" : "Ordner für die Sammlung",
                what == "program" ? nextProgram : nextData);
            if (picked != null && what == "program") nextProgram = Folders.ForProgram(picked, nextData);
            else if (picked != null) nextData = Folders.ForData(picked, nextProgram);
        }
        catch (Trouble trouble)
        {
            folderHint = trouble.Message;
        }
    }

    /// <summary>Checked once more, because the folders may be those from long ago.</summary>
    void SetUp()
    {
        folderHint = null;
        try
        {
            nextProgram = Folders.ForProgram(nextProgram, nextData);
            nextData = Folders.ForData(nextData, nextProgram);
        }
        catch (Trouble trouble)
        {
            folderHint = trouble.Message;
            PresentSetup();
            return;
        }
        Move.ClearUnfinished(nextData);
        Places.Choose(nextProgram, nextData, Folders.HasCollection(nextData));
        IsChosen = true;
        End();
    }

    async Task MoveData()
    {
        const string Title = "Die Sammlung zieht um";
        var from = Places.Data;
        var to = nextData;
        var wasUsed = Places.IsDataUsed;
        // The drive may have gone since the card was shown. An empty collection is only begun when the card said so.
        if (!Folders.HasCollection(from)) throw new MissingFolder();
        launcher.Present(Steps(Title, "", "", Step("Dateien kopieren", "wartet", 0), Step("Kartei starten", "wartet", 0)));
        await CloseApp();
        await StopServer();
        if (isEnding) return;
        Move move = null;
        string problem = null;
        try
        {
            // Some time may have gone by since the folder was picked.
            if (Folders.ForData(to, Places.Program) != to) throw Move.Occupied();
            if (!Folders.HasCollection(to))
            {
                move = new Move(from, to);
                Action<double, string> show = (share, value) => launcher.Present(Steps(Title, "Schalte den PC währenddessen nicht aus.", "",
                    Step("Dateien kopieren", value, share), Step("Kartei starten", share < 1 ? "wartet" : "läuft", share < 1 ? 0 : 0.3)));
                show(0.001, "beginnt");
                var last = Stopwatch.StartNew();
                await Task.Run(() => move.Copy((done, total) =>
                {
                    if (last.ElapsedMilliseconds < 80) return;
                    last.Restart();
                    ui.Post(_ => show(0.99 * done / Math.Max(1, total), Mega(done) + " von " + Mega(total) + " MB"), null);
                }));
                show(1, "fertig");
            }
            if (isEnding) return;
            Places.Choose(Places.Program, to, Folders.HasCollection(to));
            await Launch(installed);
            var started = server;
            if (!await Task.Run(() => started.WaitUntilReady(installed.Version, true)))
                throw new Trouble("Mit dem neuen Ordner startet Kartei nicht.");
        }
        catch (Exception error)
        {
            Log.Note("Umzug: " + error);
            problem = error is Trouble ? error.Message : Updater.IsFull(error) ? "Auf dem neuen Laufwerk ist zu wenig Platz." : "Windows meldet: " + error.Message;
        }
        if (isEnding) return;
        if (problem != null)
        {
            await StopServer();
            Places.Choose(Places.Program, from, wasUsed);
            if (move != null) await Task.Run(() => move.TakeBack());
            await StartInstalled();
            await ResumePhone();
            folderHint = problem + " Es bleibt alles, wie es war.";
            PresentFolders();
            folderHint = null;
            return;
        }
        Places.Choose(Places.Program, to, true);
        Log.Note("Die Sammlung liegt jetzt in " + to);
        if (move != null) await Task.Run(() => move.DropOld());
        await ResumePhone();
        PresentReady();
    }

    /// <summary>The old folder is out of reach, so there is nothing to take along and nothing to go back to.</summary>
    async Task BeginAnew()
    {
        if (!Folders.HasCollection(Places.Data))
        {
            if (Folders.ForData(nextData, Places.Program) != nextData) throw Move.Occupied();
            Move.ClearUnfinished(nextData);
            Places.Choose(Places.Program, nextData, Folders.HasCollection(nextData));
        }
        await Restart();
    }

    async Task CloseApp()
    {
        if (app == null) return;
        app.FormClosing -= OnAppClosing;
        app.Close();
        settings.Save();
        app = null;
        await Task.Yield();
    }

    void Fail(Exception error)
    {
        Log.Note(error.ToString());
        if (isEnding) return;
        if (error is MissingFolder)
        {
            launcher.Present(new
            {
                title = "Die Sammlung ist nicht da",
                text = "Kartei sucht sie in diesem Ordner:\n" + Places.Data + "\n\nLiegt er auf einem anderen Laufwerk? Schließe es an und versuche es noch einmal.",
                buttons = new[] { Button("Anderer Ordner", "folders", false), Button("Noch einmal versuchen", "retry", true) },
            });
            launcher.ComeForward();
            return;
        }
        var reason = error is Trouble ? error.Message
            : Updater.IsFull(error) ? "Auf der Festplatte ist zu wenig Platz. Kartei braucht etwa 2 GB."
            : "Windows meldet: " + error.Message;
        if (app != null) app.Hide();
        if (!launcher.IsLoaded)
        {
            // The card itself is what does not work.
            MessageBox.Show(reason + "\n\nMehr dazu steht in " + Places.Log, "Kartei", MessageBoxButtons.OK, MessageBoxIcon.Error);
            End();
            return;
        }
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
        // These are there to end what is going on.
        var isFree = action == "cancel" || action == "later" || action == "log";
        if (isBusy && !isFree) return;
        try
        {
            if (!isFree) isBusy = true;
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
                case "pick-program":
                case "pick-data":
                    Pick(action.Substring(5));
                    PresentSetup();
                    break;
                case "set-up":
                    SetUp();
                    break;
                case "folders":
                case "folders-keep":
                    folderHint = null;
                    PresentFolders();
                    break;
                case "pick-new-data":
                    Pick("data");
                    PresentFoldersWith(nextData);
                    break;
                case "folders-move":
                    await MoveData();
                    break;
                case "folders-new":
                    await BeginAnew();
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
        finally
        {
            if (!isFree) isBusy = false;
        }
    }

    async Task Restart()
    {
        if (!Setup.IsInPlace)
        {
            PresentSetup();
            return;
        }
        await CloseApp();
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

    /// <summary>Call it once the server runs. What was allowed stays allowed after every start.</summary>
    async Task ResumePhone()
    {
        isUp = true;
        if (settings.Phone) await AllowPhone(true);
        phoneHint = null;
    }

    /// <summary>Kartei was started a second time.</summary>
    public void ShowAgain()
    {
        ui.Post(_ =>
        {
            // Without an answer the other one waits for the end of this one.
            if (isEnding) return;
            if (app != null && app.Visible) app.ComeForward();
            else launcher.ComeForward();
            Program.Shown.Set();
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
        if (app != null) app.Dispose();
        launcher.Dispose();
        ExitThread();
    }
}
