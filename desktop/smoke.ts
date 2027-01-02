/**
 * Tries the Windows program like a person would and stops at the first thing that is wrong. Needs desktop:build before.
 *
 *   npm run desktop:smoke
 *
 * Everything happens in a folder of its own, and updates come from this script. Windows open while it runs. The server
 * gets a proxy that does not exist, so it never fetches the catalogue, prices or pictures from their sources.
 */
import { type ChildProcess, execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import {
  cpSync,
  createReadStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer as createHttp, type Server } from 'node:http';
import { type AddressInfo, connect, createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { type Browser, chromium, type Page } from '@playwright/test';
import { ROOT } from '../src/server/config.ts';
import { CSC, piece, type Release, unzip } from './build.ts';
import { zip } from './zip.ts';

const BUILT = path.join(ROOT, 'dist-desktop');
const LOOK = path.join(ROOT, '.look');
// Always the same, because the firewall of Windows asks once for every place a program runs from.
// Windows may name the folder in its short form, like RUNNER~1, and the processes are found by the long one.
const home = path.join(realpathSync.native(os.tmpdir()), 'kartei-smoke');
const served = path.join(home, 'release');
/** Chosen in the first step. A space and an umlaut, because real folders have them too. */
const program = path.join(home, 'Meine Programme', 'Kartei');
const exe = path.join(program, 'Kartei.exe');
/** What never moves. */
const own = path.join(home, 'Kartei');
let data = path.join(home, 'Großes Laufwerk', 'Kartei');
const settingsFile = path.join(own, 'einstellungen.json');
/** The launcher takes this instead of the window of Windows for picking a folder. */
const picked = path.join(home, 'ordnerwahl.txt');

const step = (text: string) => console.log(`--- ${text}`);
const check = (isRight: boolean, text: string) => {
  if (!isRight) throw new Error(text);
};
const json = <T>(file: string): T => JSON.parse(readFileSync(file, 'utf8')) as T;

const listening = async (server: Server | ReturnType<typeof createServer>, host = '127.0.0.1') => {
  server.listen(0, host);
  await once(server, 'listening');
  return (server.address() as AddressInfo).port;
};
const freePort = async () => {
  const server = createServer();
  const port = await listening(server);
  server.close();
  await once(server, 'close');
  return port;
};
const until = async (what: string, isSo: () => boolean | Promise<boolean>, seconds = 30) => {
  const end = Date.now() + seconds * 1000;
  while (!(await isSo())) {
    check(Date.now() < end, `After ${seconds} seconds still not: ${what}`);
    await sleep(50);
  }
};
const isReachable = (host: string, port: number) =>
  new Promise<boolean>((resolve) => {
    const socket = connect(port, host);
    const answer = (is: boolean) => {
      socket.destroy();
      resolve(is);
    };
    socket.on('connect', () => answer(true)).on('error', () => answer(false));
    socket.setTimeout(1000, () => answer(false));
  });

// ---- the releases

const original = json<Release>(path.join(BUILT, 'desktop.json'));
let asked: string[] = [];
/** Cuts the next download of this file in the middle. */
let cut = '';
const releases = createHttp((request, response) => {
  const name = path.basename(request.url!);
  asked.push(name);
  const file = path.join(served, name);
  if (!existsSync(file)) return void response.writeHead(404).end();
  const size = readFileSync(file).length;
  const from = Number(/^bytes=(\d+)-$/.exec(request.headers.range ?? '')?.[1] ?? 0);
  response.writeHead(from ? 206 : 200, {
    'content-length': size - from,
    ...(from && { 'content-range': `bytes ${from}-${size - 1}/${size}` }),
  });
  if (from) asked.push(`${name} from ${from > 0 ? 'the middle' : 'the start'}`);
  if (cut === name) {
    cut = '';
    createReadStream(file, { end: Math.floor(size / 2) })
      .on('data', (part) => response.write(part))
      .on('end', () => response.destroy());
  } else createReadStream(file, { start: from }).pipe(response);
});
const releasesPort = await listening(releases);

/** Offers a release. `edit` changes its files before. */
const offer = async (
  build: string,
  { edit, change }: { edit?: (dir: string) => void; change?: (release: Release) => void } = {},
): Promise<Release> => {
  const release: Release = structuredClone(original);
  release.build = build.padEnd(40, '0');
  release.version = `${original.version.split('+')[0]}+${release.build.slice(0, 7)}`;
  release.base = `http://127.0.0.1:${releasesPort}/`;
  release.notes = `Probe ${build} <b>mit Zeichen</b>`;
  const file = path.join(served, `app-${build}.zip`);
  if (edit) {
    const dir = path.join(home, `edit-${build}`);
    unzip(path.join(BUILT, original.app.file), dir);
    edit(dir);
    await zip(dir, file);
  } else cpSync(path.join(BUILT, original.app.file), file);
  release.app = piece(file);
  change?.(release);
  writeFileSync(path.join(served, 'desktop.json'), JSON.stringify(release));
  asked = [];
  return release;
};

// ---- the program

interface Run {
  /** Port of the browser inside the windows. */
  debug: number;
  process: ChildProcess;
  /** Of the installed program. The file from the downloads hands over to it. */
  pid: number;
  ended: Promise<unknown>;
  browser: Browser;
  launcher: Page;
}
let current: Run | null = null;

const pageOf = async (browser: Browser, isWanted: (page: Page) => Promise<boolean>, seconds = 60): Promise<Page> => {
  let found: Page | undefined;
  await until(
    'the window is there',
    async () => {
      for (const page of browser.contexts().flatMap((context) => context.pages())) {
        if (await isWanted(page).catch(() => false)) found = page;
      }
      return found !== undefined;
    },
    seconds,
  );
  return found!;
};

const start = async (file = exe, updates = `http://127.0.0.1:${releasesPort}/desktop.json`): Promise<Run> => {
  const debug = await freePort();
  const child = spawn(file, [], {
    cwd: home,
    stdio: 'ignore',
    env: {
      ...process.env,
      KARTEI_HOME: home,
      KARTEI_UPDATES: updates,
      KARTEI_BROWSER: `--remote-debugging-port=${debug}`,
      NODE_USE_ENV_PROXY: '1',
      HTTP_PROXY: 'http://127.0.0.1:9',
      HTTPS_PROXY: 'http://127.0.0.1:9',
      NO_PROXY: 'localhost,127.0.0.1',
    },
  });
  return join(child, debug);
};

/** Looks into the windows of the program that runs. */
const join = async (child: ChildProcess, debug: number): Promise<Run> => {
  const ended = child.exitCode === null ? once(child, 'exit') : Promise.resolve();
  const address = `http://127.0.0.1:${debug}`;
  await until('the launcher shows something', () =>
    fetch(`${address}/json/version`).then(
      (answer) => answer.ok,
      () => false,
    ),
  );
  const browser = await chromium.connectOverCDP(address);
  const launcher = await pageOf(browser, async (page) => (await page.title()) === 'Kartei Launcher');
  const pid = Number(inProgram('$_.Id'));
  current = { debug, process: child, pid, ended, browser, launcher };
  return current;
};

const title = ({ launcher }: Run, text: string, seconds = 90) =>
  launcher.getByRole('heading', { name: text }).waitFor({ timeout: seconds * 1000 });
const appOf = async ({ browser }: Run) => {
  const page = await pageOf(browser, async (one) => one.url().startsWith('http://localhost:'));
  await page.waitForLoadState();
  return page;
};
const look = async (page: Page, name: string) => {
  mkdirSync(LOOK, { recursive: true });
  await page.screenshot({ path: path.join(LOOK, `launcher-${name}.png`) });
};
/** The installed program is started by others as well, so it is found by its place. */
const inProgram = (command: string) => {
  const find = `Get-Process Kartei -ErrorAction Ignore | Where-Object Path -like '${home}\\*'`;
  return spawnSync('powershell.exe', ['-NoProfile', '-Command', `${find} | ForEach-Object { ${command} }`], {
    encoding: 'utf8',
  }).stdout;
};
/** Clicks the cross of the window of the app. Windows only tells it apart from "end task" when it is done like this. */
const CLOSER = `using System; using System.Runtime.InteropServices;
static class Closer {
  delegate bool Each(IntPtr window, IntPtr more);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each each, IntPtr more);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr window, int what);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr window, int message, IntPtr what, IntPtr more);
  static int Main(string[] args) {
    var closed = 0;
    EnumWindows((window, _) => {
      uint process;
      GetWindowThreadProcessId(window, out process);
      // The launcher has no frame that could be pulled.
      if (process == uint.Parse(args[0]) && IsWindowVisible(window) && (GetWindowLong(window, -16) & 0x40000) != 0) {
        PostMessage(window, 0x112, (IntPtr)0xF060, IntPtr.Zero);
        closed++;
      }
      return true;
    }, IntPtr.Zero);
    return closed == 1 ? 0 : 1;
  }
}`;
const closer = path.join(home, 'closer.exe');
const closeApp = async () => {
  if (!existsSync(closer)) {
    writeFileSync(path.join(home, 'closer.cs'), CLOSER);
    execFileSync(CSC, ['/nologo', `/out:${closer}`, path.join(home, 'closer.cs')], { stdio: 'inherit' });
  }
  const id = current!.pid;
  await until('the window of the app can be closed', () => spawnSync(closer, [String(id)]).status === 0, 10);
};
const isAlive = (pid: number) => {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};
const gone = async (run: Run, port: number) => {
  await until('the server has ended', async () => !(await isReachable('127.0.0.1', port)), 15);
  await until('the program has ended', () => !isAlive(run.pid), 15);
  await run.browser.close();
  current = null;
};

const api = (page: Page, url: string, body?: unknown) =>
  page.evaluate(
    async ([to, sent]) => {
      const answer = await fetch(
        to as string,
        sent ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(sent) } : {},
      );
      const text = await answer.text();
      if (!answer.ok) throw new Error(`${to}: ${answer.status} ${text}`);
      return text;
    },
    [url, body] as const,
  );
const add = (page: Page, name: string) =>
  api(page, '/api/entries', {
    requestId: `smoke-test-${name}`,
    manual: { game: 'pokemon', name, setName: 'Test', number: null, rarity: null },
  });
const has = async (page: Page, name: string) => (await api(page, '/api/collection')).includes(name);
const port = () => json<{ Port: number }>(settingsFile).Port;
const installed = () =>
  json<{ Version: string; Runtime: string; Bad: string | null }>(path.join(program, 'installiert.json'));

const run = async () => {
  rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  mkdirSync(served, { recursive: true });
  for (const { file } of [original.launcher, original.runtime]) cpSync(path.join(BUILT, file), path.join(served, file));
  mkdirSync(own, { recursive: true });
  // Somebody may have a Kartei of their own on this computer.
  writeFileSync(settingsFile, JSON.stringify({ Port: await freePort(), OpensAtOnce: true }));
  const first = await offer('aaaaaaa');

  step('A download that is cut off goes on where it stopped, and the program installs itself');
  cut = original.runtime.file;
  const loaded = path.join(home, 'Download');
  mkdirSync(loaded);
  cpSync(path.join(BUILT, 'Kartei.exe'), path.join(loaded, 'Kartei.exe'));
  let now = await start(path.join(loaded, 'Kartei.exe'));
  await title(now, 'Kartei einrichten');
  await now.launcher.getByTitle(path.join(own, 'daten'), { exact: true }).waitFor();
  await look(now.launcher, 'ordner');
  const pick = async (row: RegExp, folder: string) => {
    writeFileSync(picked, folder);
    await now.launcher.getByRole('button', { name: row }).click();
  };
  // Folders with something in them get one of their own, and what cannot work is refused.
  for (const folder of [program, data]) {
    mkdirSync(path.dirname(folder), { recursive: true });
    writeFileSync(path.join(path.dirname(folder), 'fremd.txt'), 'nicht anfassen');
  }
  await pick(/^Programm/, path.dirname(program));
  await now.launcher.getByTitle(program, { exact: true }).waitFor();
  await pick(/^Sammlung/, '\\\\nas\\karten');
  await now.launcher.getByText('Auf einem Netzlaufwerk').waitFor();
  await pick(/^Sammlung/, path.join(program, 'karten'));
  await now.launcher.getByText('zwei getrennte Ordner').waitFor();
  await look(now.launcher, 'ordner-fehler');
  await pick(/^Sammlung/, path.dirname(data));
  await now.launcher.getByTitle(data, { exact: true }).waitFor();
  const debug = now.debug;
  await now.launcher.getByRole('button', { name: 'Einrichten' }).click();
  await now.ended;
  await now.browser.close();
  now = await join(now.process, debug);
  await title(now, 'Kartei wird eingerichtet');
  await sleep(300);
  await look(now.launcher, 'einrichten');
  await title(now, 'Kartei ist bereit');
  await look(now.launcher, 'bereit');
  check(asked.includes(`${original.runtime.file} from the middle`), 'The download has started anew.');
  check(existsSync(exe) && installed().Version === first.version, 'Nothing is installed.');
  check(existsSync(path.join(home, 'Startmenü', 'Kartei.lnk')), 'The start menu has no entry.');
  check(existsSync(path.join(home, 'Desktop', 'Kartei.lnk')), 'The desktop has no symbol.');

  step('No phone gets in before there is an account');
  await now.launcher.getByRole('button', { name: /^Handy/ }).click();
  await now.launcher.getByRole('button', { name: 'Handy erlauben' }).click();
  await now.launcher.getByText('Lege zuerst in Kartei dein Konto an').waitFor();
  await now.launcher.getByRole('button', { name: 'Kartei öffnen' }).click();
  let app = await appOf(now);
  await api(app, '/api/setup', { name: 'Test', password: 'nur-ein-test' });
  await add(app, 'Testkarte');
  await app.goto(new URL('/mehr', app.url()).href);

  step('The code opens Kartei over the address in the home network');
  await app.getByRole('button', { name: /Handy verbinden/ }).click();
  await now.launcher.getByRole('button', { name: 'Handy erlauben' }).click();
  const code = now.launcher.getByRole('img', { name: /^QR-Code für http/ });
  await code.waitFor();
  const phoneUrl = (await code.getAttribute('aria-label'))!.replace('QR-Code für ', '');
  await look(now.launcher, 'handy');
  await look(app, 'app');
  const { hostname } = new URL(phoneUrl);
  check(hostname !== 'localhost' && !hostname.startsWith('127.'), `The code leads to ${hostname}.`);
  const answers = await Promise.all(Array.from({ length: 30 }, () => fetch(phoneUrl).then((answer) => answer.text())));
  check(
    answers.every((text) => text.includes('<div id="root"')),
    'The phone does not get the app.',
  );
  const login = await fetch(`${phoneUrl}api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: phoneUrl.slice(0, -1) },
    body: JSON.stringify({ name: 'Test', password: 'nur-ein-test' }),
  });
  check(login.ok, `The phone cannot sign in: ${login.status}`);
  await now.launcher.getByRole('button', { name: 'Nicht mehr erlauben' }).click();
  await until('the phone is locked out', async () => !(await isReachable(hostname, port())), 5);
  await now.launcher.getByRole('button', { name: 'Handy erlauben' }).click();
  await code.waitFor();
  await now.launcher.getByRole('button', { name: 'Schließen' }).click();

  step('The code follows when the address changes, and waits while there is no network');
  await app.getByRole('button', { name: /Handy verbinden/ }).click();
  const pretend = path.join(home, 'adressen.txt');
  for (const address of ['127.0.0.2', '127.0.0.3']) {
    writeFileSync(pretend, address);
    const moved = `http://${address}:${port()}/`;
    await now.launcher.getByRole('img', { name: `QR-Code für ${moved}` }).waitFor({ timeout: 10_000 });
    check((await fetch(moved)).ok, 'The new address leads nowhere.');
  }
  check(!(await isReachable('127.0.0.2', port())), 'The old address still works.');
  writeFileSync(pretend, '');
  await now.launcher.getByText('gerade in keinem WLAN').waitFor({ timeout: 10_000 });
  rmSync(pretend);
  await now.launcher.getByRole('img', { name: `QR-Code für ${phoneUrl}` }).waitFor({ timeout: 10_000 });
  await now.launcher.getByRole('button', { name: 'Schließen' }).click();

  step('With a phone allowed, closing the app leaves the code on the screen');
  await closeApp();
  await now.launcher.getByText('läuft für dein Handy weiter').waitFor();
  check((await fetch(phoneUrl)).ok, 'The phone is cut off.');
  await now.launcher
    .getByRole('button', { name: 'Schließen' })
    .click()
    .catch(() => {});
  // The first start was that of the file from the downloads, which has ended long ago.
  await until('the server has ended', async () => !(await isReachable('127.0.0.1', port())), 15);
  await now.browser.close();
  await sleep(500);

  step('Without internet Kartei starts anyway, and the phone is still allowed');
  let began = Date.now();
  now = await start(exe, 'http://127.0.0.1:9/desktop.json');
  app = await appOf(now);
  check(await has(app, 'Testkarte'), 'The card is gone.');
  console.log(`    open after ${((Date.now() - began) / 1000).toFixed(1)} seconds`);
  await until('the phone gets in', () => isReachable(hostname, port()), 5);
  // Closed by mistake and opened again at once, while the first one is still at its end.
  await closeApp();
  await now.launcher.getByRole('button', { name: 'Schließen' }).click();
  const closing = now;
  now = await start(exe, 'http://127.0.0.1:9/desktop.json');
  check(now.pid !== closing.pid && !isAlive(closing.pid), 'Two of them run at the same time.');
  await closing.browser.close();
  app = await appOf(now);
  check(await has(app, 'Testkarte'), 'The card is gone after opening it again at once.');
  await until('the phone gets in again', () => isReachable(hostname, port()), 5);
  const second = spawn(exe, [], { env: { ...process.env, KARTEI_HOME: home }, stdio: 'ignore' });
  check((await once(second, 'exit'))[0] === 0, 'A second start does not end.');
  await api(app, '/api/entries', {
    requestId: 'smoke-test-zwei',
    manual: { game: 'pokemon', name: 'Zweite', setName: 'Test', number: null, rarity: null },
  });
  await closeApp();
  await now.launcher.getByRole('button', { name: 'Nicht mehr erlauben' }).click();
  await now.launcher.getByRole('button', { name: 'Handy erlauben' }).waitFor();
  await now.launcher.getByRole('button', { name: 'Kartei öffnen' }).click();
  await sleep(300);
  app = await appOf(now);
  await app.evaluate("caches.open('from the old version').then(() => true)");
  await closeApp();
  await gone(now, port());

  step('An update keeps the collection, and a new launcher comes with it');
  const next = await offer('bbbbbbb', {
    change: (release) => {
      release.launcher.id = 'another';
    },
  });
  began = Date.now();
  now = await start();
  await title(now, 'Kartei wird aktualisiert');
  await look(now.launcher, 'update');
  check((await now.launcher.locator('b').count()) === 3, 'What is new has become markup.');
  app = await appOf(now);
  console.log(`    open after ${((Date.now() - began) / 1000).toFixed(1)} seconds`);
  check(installed().Version === next.version, 'The update is not installed.');
  check((await has(app, 'Testkarte')) && (await has(app, 'Zweite')), 'The update has lost cards.');
  // Otherwise the window would show the old app first, and ask for a reload.
  check(!(await app.evaluate("caches.has('from the old version')")), 'The window still shows the old version.');
  check(!asked.includes(original.runtime.file), 'The packages were fetched again.');
  check(!existsSync(path.join(data, 'vor-update')), 'The copy from before is still there.');
  await until('the new launcher is in place', () => existsSync(path.join(program, 'Kartei-alt.exe')), 20);
  await closeApp();
  await gone(now, port());

  const destroy = (after: string) => (dir: string) =>
    writeFileSync(
      path.join(dir, 'src/server/main.ts'),
      `import { writeFileSync } from 'node:fs';
      writeFileSync(process.env.KARTEI_DATA + '/app.db', 'garbage '.repeat(1000));
      ${after}`,
    );

  step('A version that does not start leads back to the old one, with all cards');
  const broken = await offer('ccccccc', { edit: destroy('process.exit(1);') });
  now = await start();
  app = await appOf(now);
  check(installed().Version === next.version && installed().Bad === broken.version, 'The broken version stays.');
  check((await has(app, 'Testkarte')) && (await has(app, 'Zweite')), 'The way back has lost cards.');
  await add(app, 'Dritte');
  await closeApp();
  await gone(now, port());
  asked = [];
  now = await start();
  app = await appOf(now);
  check(!asked.includes(broken.app.file), 'The broken version is tried again.');
  check(await has(app, 'Dritte'), 'A card from after the failed update is gone.');
  await closeApp();
  await gone(now, port());

  step('A power cut in the middle of an update leaves nothing broken');
  const hanging = await offer('ddddddd', { edit: destroy("process.stdin.on('end', () => process.exit()).resume();") });
  now = await start();
  await until('the new version has damaged the data', () =>
    readFileSync(path.join(data, 'app.db')).subarray(0, 7).equals(Buffer.from('garbage')),
  );
  now.process.kill('SIGKILL');
  await now.ended;
  await now.browser.close();
  check(installed().Version === next.version, `${hanging.version} counts as installed.`);
  await sleep(1000);

  step('An altered download is refused');
  const altered = await offer('eeeeeee', {
    change: (release) => {
      release.app.sha256 = '0'.repeat(64);
    },
  });
  now = await start();
  app = await appOf(now);
  check(installed().Version === next.version, `${altered.version} was installed.`);
  check((await has(app, 'Testkarte')) && (await has(app, 'Dritte')), 'After the power cut cards are missing.');
  await closeApp();
  await gone(now, port());

  step('Another program on the port does not matter');
  const before = port();
  const squatter = createServer().listen(before, '0.0.0.0');
  await once(squatter, 'listening');
  now = await start(exe, 'http://127.0.0.1:9/desktop.json');
  app = await appOf(now);
  check(port() !== before && new URL(app.url()).port === String(port()), 'The port is not another one.');
  check(await has(app, 'Testkarte'), 'On another port the card is gone, or nobody is signed in.');
  squatter.close();
  await closeApp();
  await gone(now, port());

  step('A server that dies while it starts gets a second chance');
  const { Runtime, Version } = installed();
  const main = path.join(program, 'versionen', `runtime-${Runtime}`, Version.replace('+', '-'), 'src/server/main.ts');
  const healthy = readFileSync(main, 'utf8');
  const flag = path.join(home, 'stirbt-einmal.txt');
  const dying = `import { existsSync as isSet, rmSync as unset } from 'node:fs';
    if (isSet(${JSON.stringify(flag)})) { unset(${JSON.stringify(flag)}); process.exit(7); }\n`;
  writeFileSync(main, dying + healthy);
  writeFileSync(flag, '');
  now = await start(exe, 'http://127.0.0.1:9/desktop.json');
  app = await appOf(now);
  check(!existsSync(flag) && (await has(app, 'Testkarte')), 'It has not been tried again.');
  check(/mit 7 beendet/.test(readFileSync(path.join(own, 'protokoll.txt'), 'utf8')), 'The reason is not in the log.');
  writeFileSync(main, healthy);
  await closeApp();
  await gone(now, port());

  step('The collection moves into another folder');
  const offline = 'http://127.0.0.1:9/desktop.json';
  now = await start(exe, offline);
  app = await appOf(now);
  await app.goto(new URL('/mehr', app.url()).href);
  await app.getByRole('button', { name: /Ordner der Sammlung/ }).click();
  const old = data;
  mkdirSync(path.join(old, 'photos', 'probe'), { recursive: true });
  for (let i = 0; i < 400; i++) writeFileSync(path.join(old, 'photos', 'probe', `${i}.jpg`), 'x'.repeat(50_000));
  const moved = path.join(home, 'Neue Platte');
  await pick(/^Sammlung/, moved);
  await now.launcher.getByText('ziehen um').waitFor();
  await look(now.launcher, 'umzug');
  // Somebody puts something into the folder before the click. It is theirs, and the collection stays where it is.
  mkdirSync(moved, { recursive: true });
  const foreign = path.join(moved, 'fremd.txt');
  writeFileSync(foreign, 'nicht anfassen');
  await now.launcher.getByRole('button', { name: 'Umziehen' }).click();
  await now.launcher.getByText('inzwischen etwas anderes').waitFor();
  check(existsSync(foreign), 'A refused move has deleted a foreign file.');
  check(existsSync(path.join(old, 'app.db')), 'A refused move has touched the collection.');
  rmSync(foreign);
  // What an interrupted attempt leaves behind does not get in the way.
  writeFileSync(path.join(moved, 'umzug-nicht-fertig.txt'), 'app.db');
  writeFileSync(path.join(moved, 'app.db'), 'only the half');
  await pick(/^Sammlung/, moved);
  await now.launcher.getByText('ziehen um').waitFor();
  await now.launcher.getByRole('button', { name: 'Umziehen' }).evaluate((button: { click(): void }) => {
    button.click();
    button.click();
  });
  await title(now, 'Kartei ist bereit');
  data = moved;
  check(readdirSync(path.join(data, 'photos', 'probe')).length === 400, 'Photos are missing after the move.');
  check(existsSync(path.join(data, 'app.db')) && !existsSync(old), 'The collection has not moved as a whole.');
  check(existsSync(path.join(path.dirname(old), 'fremd.txt')), 'A foreign file next to it is gone.');
  await now.launcher.getByRole('button', { name: 'Kartei öffnen' }).click();
  app = await appOf(now);
  check((await has(app, 'Testkarte')) && (await has(app, 'Dritte')), 'The move has lost cards.');
  await closeApp();
  await gone(now, port());

  step('A drive that is not plugged in never leads to an empty collection');
  renameSync(data, `${data} weg`);
  now = await start(exe, offline);
  await title(now, 'Die Sammlung ist nicht da');
  await look(now.launcher, 'fehlt');
  check(!existsSync(data), 'A new collection was begun.');
  renameSync(`${data} weg`, data);
  await now.launcher.getByRole('button', { name: 'Noch einmal versuchen' }).click();
  app = await appOf(now);
  check(await has(app, 'Dritte'), 'The collection is not found again.');
  await closeApp();
  await gone(now, port());

  step('Removing it keeps the collection');
  const removal = spawn(exe, ['--uninstall', '--quiet'], {
    env: { ...process.env, KARTEI_HOME: home },
    stdio: 'ignore',
  });
  check((await once(removal, 'exit'))[0] === 0, 'It cannot be removed.');
  await until('the program is gone', () => !existsSync(program), 20);
  check(!existsSync(path.join(home, 'Startmenü', 'Kartei.lnk')), 'The entry in the start menu stays.');
  check(existsSync(path.join(data, 'app.db')), 'The collection is gone.');
  check(existsSync(path.join(home, 'Meine Programme', 'fremd.txt')), 'A foreign file is gone.');
  check(
    !/tcgcsv\.com antwortet/.test(readFileSync(path.join(own, 'protokoll.txt'), 'utf8')),
    'The sources were asked.',
  );
};

/** What somebody in front of the computer would see. Without it, a run on another computer leaves nothing to go by. */
const showScreen = () => {
  mkdirSync(LOOK, { recursive: true });
  const script = `
    Add-Type -AssemblyName System.Windows.Forms, System.Drawing
    $area = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
    $picture = New-Object System.Drawing.Bitmap $area.Width, $area.Height
    [System.Drawing.Graphics]::FromImage($picture).CopyFromScreen($area.Location, [System.Drawing.Point]::Empty, $area.Size)
    $picture.Save('${path.join(LOOK, 'bildschirm.png')}')
    Get-Process Kartei, msedgewebview2 -ErrorAction Ignore | Format-Table Id, Name, CPU, StartTime, MainWindowTitle, Path -AutoSize | Out-String -Width 220`;
  const { stdout, stderr } = spawnSync('powershell.exe', ['-NoProfile', '-Command', script], { encoding: 'utf8' });
  console.error(stdout, stderr);
};

try {
  await run();
  step('Everything works');
} catch (error) {
  console.error(error);
  // On a computer of somebody the screen is nobody's business.
  if (process.env.CI) showScreen();
  const open = current as Run | null;
  if (open) await look(open.launcher, 'fehler').catch(() => {});
  inProgram('Stop-Process $_ -Force');
  const log = path.join(own, 'protokoll.txt');
  if (existsSync(log)) console.error(readFileSync(log, 'utf8').split('\n').slice(-60).join('\n'));
  process.exitCode = 1;
} finally {
  releases.closeAllConnections();
  releases.close();
  await sleep(1500);
  try {
    rmSync(home, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  } catch (error) {
    console.error('The folder of the test stays:', error);
  }
}
// A connection to a window that is gone must not keep this process.
process.exit();
