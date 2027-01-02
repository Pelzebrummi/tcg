/**
 * Builds the Windows program into dist-desktop/: the launcher, two archives and desktop.json, which names them.
 *
 *   npm run desktop:build            everything, on Windows only
 *
 * KARTEI_BUILD is the commit, KARTEI_RELEASE the name of the release it will lie in, KARTEI_NOTES what is new.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  cpSync,
  existsSync,
  globSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { ROOT } from '../src/server/config.ts';
import { zip } from './zip.ts';

const OUT = path.join(ROOT, 'dist-desktop');
const WORK = path.join(OUT, '.work');
/** Survives a clean build, so that nothing is fetched twice. */
const CACHE = path.join(ROOT, 'node_modules', '.cache', 'kartei-desktop');
const LAUNCHER = path.join(import.meta.dirname, 'launcher');
const WINDOWS = process.env.SystemRoot ?? 'C:\\Windows';
/** The compiler that is part of every Windows. It knows C# 5. */
export const CSC = path.join(WINDOWS, 'Microsoft.NET/Framework64/v4.0.30319/csc.exe');

/** Microsoft's windows for web pages. The checksum is that of the package on nuget.org. */
const WEBVIEW = {
  version: '1.0.4443.33',
  sha256: 'a570cb0767db31c525040c4f889aa32cedbd71ff92d5fc2e0e98b85f9530d44b',
};
/** Goes up when the archive with the packages is put together in another way. */
const RUNTIME_FORMAT = 1;

const sha256 = (data: Buffer | string) => createHash('sha256').update(data).digest('hex');
const read = (file: string) => readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
const say = (text: string) => console.log(`--- ${text}`);

const fetched = async (url: string): Promise<Buffer> => {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url} answers ${answer.status}`);
  return Buffer.from(await answer.arrayBuffer());
};

/** A file from the internet whose content is known beforehand. */
const download = async (url: string, name: string, expected: string): Promise<string> => {
  const file = path.join(CACHE, name);
  if (existsSync(file) && sha256(readFileSync(file)) === expected) return file;
  const data = await fetched(url);
  if (sha256(data) !== expected) throw new Error(`${url} is not the expected file`);
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(file, data);
  return file;
};

/** With the tar of Windows, because the one of Git Bash does not know zip files. */
export const unzip = (file: string, dir: string): void => {
  mkdirSync(dir, { recursive: true });
  execFileSync(path.join(WINDOWS, 'System32', 'tar.exe'), ['-x', '-f', file, '-C', dir], { stdio: 'inherit' });
};

/** An icon file may hold PNG pictures. Every size is drawn from the vector. */
const icon = async (svg: string, sizes: readonly number[]): Promise<Buffer> => {
  const pictures = await Promise.all(
    sizes.map((size) => sharp(Buffer.from(svg), { density: 300 }).resize(size, size).png().toBuffer()),
  );
  const head = Buffer.alloc(6 + 16 * sizes.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(sizes.length, 4);
  let offset = head.length;
  pictures.forEach((picture, index) => {
    const at = 6 + 16 * index;
    head.writeUInt8(sizes[index]! % 256, at);
    head.writeUInt8(sizes[index]! % 256, at + 1);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(picture.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += picture.length;
  });
  return Buffer.concat([head, ...pictures]);
};

/** One page without any other file, because it is shown before anything is installed. */
const page = (): string => {
  const ui = (name: string) => read(path.join(LAUNCHER, 'ui', name));
  const font = readFileSync(path.join(ROOT, 'src/web/ui/fonts/sofia-sans-condensed-latin-wght-normal.woff2'));
  const face = `@font-face{font-family:"Sofia Sans Condensed";font-weight:1 1000;src:url(data:font/woff2;base64,${font.toString('base64')})}`;
  const parts: Record<string, string> = {
    '/* launcher.css */': face + ui('launcher.css'),
    '<!-- icon.svg -->': read(path.join(ROOT, 'src/web/public/icons/icon.svg')).replace(
      '<svg ',
      '<svg aria-hidden="true" ',
    ),
    '/* qrcode.js */': read(path.join(ROOT, 'node_modules/qrcode-generator/dist/qrcode.js')),
    '/* launcher.js */': ui('launcher.js'),
  };
  let html = ui('index.html');
  for (const [place, content] of Object.entries(parts)) {
    if (html.split(place).length !== 2) throw new Error(`index.html has no place for ${place}`);
    html = html.replace(place, () => content);
  }
  return html;
};

const buildLauncher = async (): Promise<string> => {
  const dir = path.join(WORK, 'launcher');
  const { version } = WEBVIEW;
  const address = `https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/${version}/microsoft.web.webview2.${version}.nupkg`;
  unzip(await download(address, `webview2-${version}.zip`, WEBVIEW.sha256), path.join(dir, 'webview'));
  const sources = globSync('*.cs', { cwd: LAUNCHER }).sort();
  const manifest = path.join(LAUNCHER, 'app.manifest');
  const html = page();
  const inputs = [html, read(manifest), WEBVIEW.sha256, ...sources.map((name) => read(path.join(LAUNCHER, name)))];
  const id = sha256(inputs.join('\0')).slice(0, 12);

  const libraries = ['Core', 'WinForms'].map((name) =>
    path.join(dir, 'webview/lib/net462', `Microsoft.Web.WebView2.${name}.dll`),
  );
  writeFileSync(path.join(dir, 'launcher.html'), html);
  writeFileSync(path.join(dir, 'id.txt'), id);
  const ico = path.join(dir, 'kartei.ico');
  writeFileSync(
    ico,
    await icon(read(path.join(ROOT, 'src/web/public/icons/icon.svg')), [16, 20, 24, 32, 40, 48, 64, 256]),
  );
  const resources = [
    ...libraries,
    path.join(dir, 'webview/runtimes/win-x64/native/WebView2Loader.dll'),
    path.join(dir, 'launcher.html'),
    path.join(dir, 'id.txt'),
  ];
  const framework = ['System.IO.Compression', 'System.IO.Compression.FileSystem', 'System.Web.Extensions'];
  execFileSync(
    CSC,
    [
      '/nologo',
      '/target:winexe',
      '/platform:x64',
      '/optimize',
      '/warnaserror',
      '/codepage:65001',
      `/out:${path.join(OUT, 'Kartei.exe')}`,
      `/win32icon:${ico}`,
      `/win32manifest:${manifest}`,
      ...framework.map((name) => `/r:${name}.dll`),
      ...libraries.map((file) => `/r:${file}`),
      ...resources.map((file) => `/resource:${file},${path.basename(file)}`),
      ...sources.map((name) => path.join(LAUNCHER, name)),
    ],
    { stdio: 'inherit' },
  );
  return id;
};

interface Lock {
  packages: Record<string, { version?: string; dev?: boolean; devOptional?: boolean }>;
}

/** Node and the packages. They change rarely, so an update usually goes without them. */
const buildRuntime = async (): Promise<string> => {
  const releases = JSON.parse(String(await fetched('https://nodejs.org/dist/index.json'))) as { version: string }[];
  // The newest 24, as in the Dockerfile: every build brings the current security fixes.
  const node = releases.find(({ version }) => version.startsWith('v24.'))!.version;
  const { packages } = JSON.parse(read(path.join(ROOT, 'package-lock.json'))) as Lock;
  const used = Object.entries(packages)
    .filter(([name, { dev, devOptional }]) => name !== '' && !dev && !devOptional)
    .map(([name, { version }]) => `${name}@${version}`);
  const id = sha256([RUNTIME_FORMAT, node, ...used].join('\n')).slice(0, 12);
  const archive = path.join(CACHE, `runtime-${id}.zip`);
  const target = path.join(OUT, `runtime-${id}.zip`);
  if (!existsSync(archive)) {
    say(`Node ${node} and ${used.length} packages`);
    const dir = path.join(WORK, 'runtime');
    mkdirSync(dir, { recursive: true });
    const sums = String(await fetched(`https://nodejs.org/dist/${node}/SHASUMS256.txt`));
    const sum = /^([0-9a-f]{64}) {2}win-x64\/node\.exe$/m.exec(sums)![1]!;
    cpSync(
      await download(`https://nodejs.org/dist/${node}/win-x64/node.exe`, `node-${node}.exe`, sum),
      path.join(dir, 'node.exe'),
    );
    writeFileSync(
      path.join(dir, 'LICENSE-node.txt'),
      await fetched(`https://raw.githubusercontent.com/nodejs/node/${node}/LICENSE`),
    );
    for (const name of ['package.json', 'package-lock.json']) cpSync(path.join(ROOT, name), path.join(dir, name));
    execFileSync('npm ci --ignore-scripts --omit=dev --no-audit --no-fund', {
      cwd: dir,
      stdio: 'inherit',
      shell: true,
    });
    for (const name of ['package.json', 'package-lock.json']) rmSync(path.join(dir, name));
    // What belongs to other systems or is C source, and what only graphics cards need.
    const native = 'node_modules/onnxruntime-node/bin/napi-v6';
    const unused = [
      'node_modules/.bin',
      'node_modules/@img/sharp-wasm32',
      'node_modules/better-sqlite3/deps',
      'node_modules/better-sqlite3/src',
      `${native}/darwin`,
      `${native}/linux`,
      `${native}/win32/arm64`,
      `${native}/win32/x64/DirectML.dll`,
      `${native}/win32/x64/dxcompiler.dll`,
    ];
    for (const name of unused) rmSync(path.join(dir, name), { recursive: true, force: true });
    for (const name of globSync('node_modules/better-sqlite3/prebuilds/*.node', { cwd: dir })) {
      if (path.basename(name) !== 'win32-x64.node') rmSync(path.join(dir, name));
    }
    const part = path.join(CACHE, 'runtime.part.zip');
    await zip(dir, part);
    renameSync(part, archive);
  }
  cpSync(archive, target);
  return id;
};

const buildApp = async (name: string, build: string): Promise<void> => {
  execFileSync('npm run build', {
    cwd: ROOT,
    stdio: 'inherit',
    shell: true,
    env: { ...process.env, KARTEI_BUILD: build },
  });
  const dir = path.join(WORK, 'app');
  mkdirSync(dir, { recursive: true });
  for (const part of ['package.json', 'THIRD-PARTY.md', 'dist', 'src/shared', 'src/games', 'src/server']) {
    cpSync(path.join(ROOT, part), path.join(dir, part), {
      recursive: true,
      // The same as in .dockerignore.
      filter: (file) => !/(\.test|[\\/](samples?|testing|testing-setup|characters))\.(tsx?|json)$/.test(file),
    });
  }
  await zip(dir, path.join(OUT, name));
};

/** What the launcher reads, see News in launcher/Updater.cs. */
export interface Release {
  version: string;
  build: string;
  base: string;
  notes: string;
  launcher: Piece;
  runtime: Piece;
  app: Piece;
}
export interface Piece {
  id?: string;
  file: string;
  size: number;
  sha256: string;
}

export const piece = (file: string, id?: string): Piece => ({
  id,
  file: path.basename(file),
  size: statSync(file).size,
  sha256: sha256(readFileSync(file)),
});

const main = async () => {
  if (process.platform !== 'win32') throw new Error('The Windows program can only be built on Windows.');
  const build =
    process.env.KARTEI_BUILD ?? execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
  const release = process.env.KARTEI_RELEASE ?? 'desktop-test';
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(WORK, { recursive: true });

  say('Launcher');
  const launcher = await buildLauncher();
  say('Runtime');
  const runtime = await buildRuntime();
  say('Kartei');
  const app = `app-${build.slice(0, 7)}.zip`;
  await buildApp(app, build);

  const { version } = JSON.parse(read(path.join(ROOT, 'package.json'))) as { version: string };
  const news: Release = {
    // Must read like the version in src/server/config.ts, because the launcher waits for it.
    version: `${version}+${build.slice(0, 7)}`,
    build,
    base: `https://github.com/Pelzebrummi/tcg/releases/download/${release}/`,
    notes: process.env.KARTEI_NOTES ?? '',
    launcher: piece(path.join(OUT, 'Kartei.exe'), launcher),
    runtime: piece(path.join(OUT, `runtime-${runtime}.zip`), runtime),
    app: piece(path.join(OUT, app)),
  };
  writeFileSync(path.join(OUT, 'desktop.json'), `${JSON.stringify(news, null, 2)}\n`);
  rmSync(WORK, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  say(`Done: ${news.version}`);
};

if (import.meta.main) await main();
