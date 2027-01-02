// HTTPS in front of the test server, with the headers a reverse proxy sends, and a collection to look at.
import { readFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';

const target = { host: '127.0.0.1', port: 4280 };
const base = `http://${target.host}:${target.port}`;

for (let i = 0; i < 60; i++) {
  if (await fetch(`${base}/api/session`).then(({ ok }) => ok, () => false)) break;
  await new Promise((resolve) => setTimeout(resolve, 500));
}
const login = { name: 'Anna', password: 'geheim-genug' };
const headers = { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' };
const setup = await fetch(`${base}/api/setup`, { method: 'POST', headers, body: JSON.stringify(login) });
const cookie = setup.headers.getSetCookie().map((line) => line.split(';')[0]).join('; ');
const post = async (path: string, body: unknown) => {
  const answer = await fetch(base + path, { method: 'POST', headers: { ...headers, cookie }, body: JSON.stringify(body) });
  if (!answer.ok) throw new Error(`${path}: ${await answer.text()}`);
};
const cards = [
  ['pokemon/german/perfect-order/012', 'holo'],
  ['pokemon/german/perfect-order/120', 'holo'],
  ['pokemon/german/perfect-order/001', 'reverse-holo'],
  ['pokemon/german/perfect-order/086', 'non-holo'],
  ['pokemon/japanese/nihil-zero/012', 'holo'],
  ['pokemon/korean/nullifying-zero/012', 'holo'],
  ['cyberpunk/MS01-WNC/retail/011', 'foil'],
  ['cyberpunk/MS01-WNC/beta/011', 'foil'],
];
let n = 0;
for (const condition of ['NM', 'EX', 'GD', 'LP'])
  for (const [printKey, variantKey] of cards)
    await post('/api/entries', {
      requestId: `probe-${++n}`,
      printKey,
      variantKey,
      condition,
      quantity: (n % 3) + 1,
      location: n % 2 ? 'Ordner 1' : 'Box Rot',
    });

// Many cards with names of their own, for long lists. Some names need two lines.
let many = 0;
const addMany = async (number: number, price: number) => {
  for (let i = 0; i < number; i++) {
    many++;
    const name = `Karte ${String(many).padStart(3, '0')}${many % 3 ? '' : ' mit einem Namen, der zwei Zeilen braucht'}`;
    await post('/api/entries', {
      requestId: `many-${many}`,
      manual: { game: 'pokemon', name, setName: 'Viele Karten', number: String(many), rarity: null },
      lang: 'de',
      condition: 'NM',
      quantity: 1,
      ownPrice: price + many,
    });
  }
};
/** What the page does by itself the next time a finger lets go of it. */
let armed = '';

// Photos that wait for a confirmation, one after the other. A picture with much detail, as a real one has.
const sharp = (await import('sharp')).default;
const settings = await fetch(`${base}/api/settings`, {
  method: 'PATCH', headers: { ...headers, cookie }, body: JSON.stringify({ seriesMode: true }),
});
console.log('series mode', settings.status);
const seen = ['pokemon/german/perfect-order/012', 'pokemon/german/perfect-order/120', 'pokemon/german/perfect-order/001', 'cyberpunk/MS01-WNC/retail/011'];
for (const [i, printKey] of seen.entries()) {
  await post('/api/test/next-scan', { certainty: 'sure', lang: null, candidates: [{ printKey, variantKey: null, score: 0.9 }] });
  const noise = Buffer.from(Array.from({ length: 90 * 120 * 3 }, (_, n) => (n * (i + 7) * 2654435761) % 251));
  const body = await sharp(noise, { raw: { width: 90, height: 120, channels: 3 } }).resize(900, 1200).jpeg().toBuffer();
  const id = '0123456789abcdef'[i]!.repeat(32);
  const answer = await fetch(`${base}/api/scans/${id}`, {
    method: 'PUT', headers: { cookie, 'sec-fetch-site': 'same-origin', 'content-type': 'image/jpeg' }, body: new Uint8Array(body),
  });
  console.log('photo', i, answer.status, (await answer.text()).slice(0, 200));
}

// Plain pages next to Kartei, to see what iOS does with any page. Every page reports its touches.
const report = `
for (const type of ['touchstart', 'touchend', 'touchcancel', 'pointercancel', 'popstate', 'pagehide', 'pageshow'])
  addEventListener(type, (event) => navigator.sendBeacon('/control/event', type + ' ' + Math.round(event.timeStamp) + ' ' + location.pathname + ' ' + JSON.stringify(history.state && history.state.index)), { passive: true, capture: true });
// Where the field with the focus stands while the keyboard comes.
const view = visualViewport;
const say = (why) => {
  const field = document.activeElement;
  const at = field && field !== document.body ? field.getBoundingClientRect() : null;
  navigator.sendBeacon('/control/event', 'view ' + why + ' ' + Math.round(performance.now()) + ' ' + JSON.stringify({
    inner: innerHeight, height: Math.round(view.height), top: Math.round(view.offsetTop), page: Math.round(view.pageTop), scale: view.scale,
    scroll: Math.round(scrollY), field: at && field.tagName + ' ' + (field.getAttribute('aria-label') || field.name || '') + ' ' + Math.round(at.top) + '-' + Math.round(at.bottom),
    bar: (document.querySelector('[data-bar]') || { getBoundingClientRect: () => ({ top: 0, bottom: 0 }) }).getBoundingClientRect().bottom }));
};
addEventListener('focusin', () => { say('focusin'); for (const ms of [100, 400, 1000, 2000]) setTimeout(() => say('nach' + ms), ms); });
view.addEventListener('resize', () => say('resize'));
view.addEventListener('scroll', () => say('scroll'));
`;
// Changes a list while the page still glides, for which a test from outside is too slow.
const glide = `
const inSight = () => {
  const lines = [...document.querySelectorAll('main [data-index]')].map((line) =>
    [Number(line.dataset.index), Math.round(line.getBoundingClientRect().top), line.innerText.replace(/\\s+/g, ' ').slice(0, 24)]);
  return { y: Math.round(scrollY), lines: lines.length, first: lines[0], sight: lines.filter(([, top]) => top > 150 && top < innerHeight).slice(0, 2) };
};
const write = (text) => {
  const field = document.querySelector('main [type=search]');
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, text);
  field.dispatchEvent(new Event('input', { bubbles: true }));
};
const acts = {
  suche: () => write('Karte 1'),
  leeren: () => write(''),
  falten: () => [...document.querySelectorAll('main [data-index] button')].find((button) => button.innerText.includes('Viele Karten')).click(),
};
let next = '';
addEventListener('touchstart', () => fetch('/control/armed').then((answer) => answer.text()).then((what) => { next = what || next; }), { passive: true, capture: true });
addEventListener('touchend', () => {
  const end = Math.round(scrollY);
  setTimeout(() => {
    if (!next) return;
    const what = next;
    next = '';
    const before = inSight();
    acts[what]();
    const later = {};
    for (const ms of [0, 50, 150, 300, 600, 1200, 2500]) setTimeout(() => {
      later[ms] = inSight();
      if (ms === 2500) navigator.sendBeacon('/control/event', 'glide ' + what + ' ' + JSON.stringify({ end, before, later }));
    }, ms);
  }, 150);
}, { passive: true, capture: true });
`;
// What happens while the phone is turned, from one second before it until 2.5 seconds after it: events (r: resize,
// s: scroll), pictures (f), a clock (t) for the time without pictures, and every command to move the page (!).
const turns = `
{
  let lines = [];
  let was = '';
  let until = 0;
  const probe = document.createElement('div');
  probe.style.position = 'fixed';
  probe.style.visibility = 'hidden';
  probe.style.paddingTop = 'env(safe-area-inset-top, 0px)';
  addEventListener('DOMContentLoaded', () => document.body.append(probe));
  const note = (who, more = '') => {
    const root = document.documentElement;
    const cards = [...document.querySelectorAll('main a[href^="/sammlung/"]')].map((card) => [card.getAttribute('href').split('/').pop(), Math.round(card.getBoundingClientRect().top)]);
    const first = cards.filter(([, top]) => top > 0 && top < innerHeight).slice(0, 5).map((card) => card.join('@')).join(' ');
    const box = document.querySelector('main a[href^="/sammlung/"]')?.closest('[style*="height"]');
    const now = [
      innerWidth + 'x' + innerHeight + 'x' + root.clientWidth,
      'y' + Math.round(scrollY),
      'root' + Math.round(-root.getBoundingClientRect().top),
      'vv' + Math.round(visualViewport.pageTop) + '/' + Math.round(visualViewport.height),
      'inset' + probe.offsetHeight,
      'box' + (box ? Math.round(box.getBoundingClientRect().top + scrollY) : '-'),
      '| ' + first,
    ].join(' ');
    if (now !== was || more) lines.push([performance.now(), who + ' ' + more + now]);
    was = now;
  };
  const move = window.scrollTo;
  window.scrollTo = function (...where) {
    const to = where.length > 1 ? where[1] : where[0]?.top;
    if (performance.now() < until) note('!', 'to ' + Math.round(to) + ' ');
    return move.apply(window, where);
  };
  let begun = 0;
  addEventListener('resize', () => {
    const isNew = performance.now() > until;
    until = performance.now() + 2500;
    if (isNew) {
      begun = performance.now();
      const picture = () => { note('f'); if (performance.now() < until) requestAnimationFrame(picture); };
      requestAnimationFrame(picture);
      const clock = setInterval(() => {
        note('t');
        if (performance.now() < until) return;
        clearInterval(clock);
        const text = lines.filter(([at]) => at > begun - 1000).map(([at, line]) => Math.round(at - begun) + 'ms ' + line);
        lines = [];
        navigator.sendBeacon('/control/event', 'turn ' + location.pathname + ' ' + JSON.stringify(text.slice(0, 160)));
      }, 8);
    }
    note('r');
  });
  // A resize may be told after the movement.
  addEventListener('scroll', () => { if (lines.length > 400) lines = lines.slice(-200); note('s'); }, { passive: true });
}
`;
// The simulated iPhone has no camera. This one sees a card on a table, with writing up to the edge of the picture. After
// 14 seconds the window over the picture gets a named colour, to compare.
const fakeCamera = `
if (navigator.mediaDevices) {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1920;
  const brush = canvas.getContext('2d');
  let turn = 0;
  const draw = () => {
    brush.fillStyle = '#b08d62';
    brush.fillRect(0, 0, 1080, 1920);
    brush.fillStyle = '#2b1d10';
    brush.font = '40px system-ui';
    for (let y = 40; y < 1920; y += 56) brush.fillText('Zeile bei ' + y + ', damit man jede Unsch\u00e4rfe sofort sieht', 20 + (turn % 3), y);
    brush.fillStyle = '#fff3c4';
    brush.fillRect(150, 330, 780, 1090);
    brush.fillStyle = '#b3261e';
    brush.font = '700 72px system-ui';
    brush.fillText('Silvarro ex', 200, 430);
    brush.font = '34px system-ui';
    for (let y = 1000; y < 1380; y += 48) brush.fillText('Text auf der Karte, Zeile ' + y, 200, y);
    turn++;
  };
  navigator.mediaDevices.getUserMedia = async () => {
    draw();
    setInterval(draw, 100);
    // At first without the empty element that names a colour, so the pictures show what it is good for.
    const edge = document.querySelector('[class*="_edge_"]');
    const first = !window.cameraStarted;
    window.cameraStarted = true;
    if (edge && first) edge.style.display = 'none';
    navigator.sendBeacon('/control/event', 'camera starts, edge ' + Boolean(edge) + ', hidden ' + Boolean(edge && first));
    if (first) setTimeout(() => {
      if (edge) edge.style.display = '';
      navigator.sendBeacon('/control/event', 'edge is back');
    }, 14000);
    return canvas.captureStream(30);
  };
}
`;
const plain = (title: string, body: string, script = '', viewport = '') => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>Kontrolle</title><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover${viewport}">
<meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Kontrolle">
<style>body{font:24px system-ui;margin:0;padding:120px 20px;min-height:120vh;background:#fde}a,button{display:block;font:inherit;margin:30px 0;padding:14px}</style>
</head><body><h1>${title}</h1>${body}<script src="/control/report.js"></script><script>${script}</script></body></html>`;
const pages: Record<string, [type: string, text: string]> = {
  '/control/report.js': ['text/javascript; charset=utf-8', report + fakeCamera + glide + turns],
  '/control/a.html': [
    'text/html; charset=utf-8',
    plain(
      'Seite A',
      '<a href="/control/b.html">Weiter zu B</a><button id="c">Weiter zu C</button><button id="z" hidden>Von C zurück</button>',
      `const show = (up) => { document.querySelector('h1').textContent = up ? 'Zustand C' : 'Seite A';
        document.body.style.background = up ? '#cfc' : '#fde'; document.querySelector('#z').hidden = !up;
        document.querySelector('#c').hidden = up; };
      document.querySelector('#c').onclick = () => { history.pushState({ index: 1 }, ''); show(true); };
      document.querySelector('#z').onclick = () => history.back();
      addEventListener('popstate', () => show(Boolean(history.state)));`,
    ),
  ],
  ...Object.fromEntries(
    [
      ['k1', ''],
      ['k2', ', interactive-widget=resizes-content'],
    ].map(([name, viewport]) => [
      `/control/${name}.html`,
      [
        'text/html; charset=utf-8',
        plain(
          `Tastatur ${name}`,
          `<p>${'Zeile um Zeile Text. '.repeat(60)}</p><div data-bar style="position:fixed;left:0;right:0;bottom:0;background:#fff;padding:12px 20px 90px;border-top:2px solid red">
           <input inputmode="numeric" name="${name}" aria-label="Zahl ${name}" value="3" style="font:20px system-ui;width:80px;padding:8px"> Leiste unten</div>`,
          '',
          viewport,
        ),
      ],
    ]),
  ),
  '/control/b.html': ['text/html; charset=utf-8', plain('Seite B', '<a href="javascript:history.back()">Von B zurück</a>')],
};
const body = async (request: http.IncomingMessage) => Buffer.concat(await Array.fromAsync(request)).toString();
const now = () => new Date().toISOString().slice(11, 23);

https
  // A connection closed just when a request comes on it would look like a server that cannot be reached.
  .createServer({ key: readFileSync('tls.key'), cert: readFileSync('tls.pem'), keepAliveTimeout: 60_000 }, async (request, response) => {
    if (request.url === '/control/event') {
      console.log(now(), 'PAGE', await body(request));
      return response.writeHead(204).end();
    }
    if (request.url === '/control/armed') {
      const what = armed;
      armed = '';
      return response.writeHead(200, { 'content-type': 'text/plain', 'cache-control': 'no-store' }).end(what);
    }
    const [, what, number, price] = /^\/control\/do\/([a-z]+)(?:\/(\d+)\/(\d+))?$/.exec(request.url ?? '') ?? [];
    if (what) {
      if (what === 'add') await addMany(Number(number), Number(price));
      else armed = what;
      console.log(now(), 'DO', what, number ?? '', price ?? '');
      return response.writeHead(204).end();
    }
    const page = pages[request.url ?? ''];
    if (page) return response.writeHead(200, { 'content-type': page[0], 'cache-control': 'no-store' }).end(page[1]);
    const forwarded = { 'x-forwarded-proto': 'https', 'x-forwarded-for': '192.168.1.20' };
    const { method, url } = request;
    // Without compression the page can be changed on its way.
    const { 'accept-encoding': _coding, ...sent } = request.headers;
    const inner = http.request({ ...target, method, path: url, headers: { ...sent, ...forwarded } }, (answer) => {
      console.log(now(), method, url, answer.statusCode);
      if (answer.statusCode === 200 && answer.headers['content-type']?.startsWith('text/html') && process.env.REPORT) {
        // Kartei itself, with nothing but the report of the touches added.
        const { 'content-length': _length, ...rest } = answer.headers;
        response.writeHead(200, rest);
        const parts: Buffer[] = [];
        answer.on('data', (part) => parts.push(part));
        answer.on('end', () =>
          response.end(Buffer.concat(parts).toString().replace('</head>', '<script src="/control/report.js"></script></head>')),
        );
        return;
      }
      response.writeHead(answer.statusCode!, answer.headers);
      answer.pipe(response);
    });
    inner.on('error', () => response.writeHead(502).end());
    request.pipe(inner);
  })
  .listen(8443, '127.0.0.1', () => console.log('ready'));
