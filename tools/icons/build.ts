// Draws the app icon and the start pictures. Run once after a change: node tools/icons/build.ts
// iOS never updates either of an installed app, so changes only reach new installations.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const out = path.resolve(import.meta.dirname, '../../src/web/public/icons');

/** An index card with a tab. All cards share the left edge; only the tab moves. */
const card = (top: number, tabLeft: number, fill: string) => {
  const [left, right, bottom, r, tab, tabWidth] = [92, 420, 436, 20, 40, 104];
  const t = tabLeft;
  return `<path fill="${fill}" d="M${left} ${top + (t === left ? 0 : r)}
    ${t === left ? '' : `a${r} ${r} 0 0 1 ${r} ${-r}H${t}`}
    V${top - tab + 14}a14 14 0 0 1 14-14H${t + tabWidth - 14}a14 14 0 0 1 14 14V${top}
    ${t + tabWidth === right ? '' : `H${right - r}a${r} ${r} 0 0 1 ${r} ${r}`}
    V${bottom - r}a${r} ${r} 0 0 1 ${-r} ${r}H${left + r}a${r} ${r} 0 0 1 ${-r} ${-r}Z"/>`;
};

const drawing = `
  ${card(136, 316, '#aab8f5')}
  ${card(188, 204, '#f5c83f')}
  ${card(240, 92, '#ffffff')}
  <path stroke="#d0353f" stroke-width="9" d="M92 296H420"/>
  <path stroke="#c3d2e6" stroke-width="7" d="M124 340H388M124 384H388"/>`;

const svg = (body: string, corner = 0) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="${corner}" fill="#2c3fc0"/>${body}</svg>`;

mkdirSync(out, { recursive: true });
writeFileSync(path.join(out, 'icon.svg'), svg(drawing, 112));
const square = Buffer.from(svg(drawing));
// Launchers cut "maskable" icons to a circle, so the drawing keeps clear of the corners.
const maskable = Buffer.from(svg(`<g transform="translate(56 50) scale(.78)">${drawing}</g>`));
await Promise.all([
  sharp(square).resize(180).png().toFile(path.join(out, 'apple-touch-icon.png')),
  sharp(Buffer.from(svg(drawing, 112)))
    .resize(192)
    .png()
    .toFile(path.join(out, 'icon-192.png')),
  sharp(Buffer.from(svg(drawing, 112)))
    .resize(512)
    .png()
    .toFile(path.join(out, 'icon-512.png')),
  sharp(maskable).resize(512).png().toFile(path.join(out, 'icon-maskable-512.png')),
]);

/**
 * What iOS shows until the app is there. Whether the phone was light or dark at the installation would count forever,
 * so the picture suits both: the icon grows to fill the screen. Width and height in points and the pixels per point.
 */
const SCREENS = [
  [375, 667, 2], // SE
  [375, 812, 3], // X, Xs, 11 Pro, 12 mini, 13 mini
  [390, 844, 3], // 12, 13, 14, 16e, 17e
  [393, 852, 3], // 14 Pro, 15, 15 Pro, 16
  [402, 874, 3], // 16 Pro, 17, 17 Pro, 18 Pro
  [414, 896, 2], // Xr, 11
  [414, 896, 3], // Xs Max, 11 Pro Max
  [420, 912, 3], // Air
  [428, 926, 3], // 12 Pro Max, 13 Pro Max, 14 Plus
  [430, 932, 3], // 14 Pro Max, 15 Plus, 15 Pro Max, 16 Plus
  [440, 956, 3], // 16 Pro Max, 17 Pro Max, 18 Pro Max
  [466, 678, 3], // Duo, closed
  [626, 890, 3], // Duo, open
] as const;

const links = SCREENS.map(([width, height, ratio]) => {
  const href = `/icons/start-${width}-${ratio}.png`;
  // iOS 27 compares device-height wrongly and would show nothing, so width and ratio must do.
  return {
    href,
    size: [width * ratio, height * ratio, 200 * ratio] as const,
    html: `<link rel="apple-touch-startup-image" href="${href}" media="(device-width: ${width}px) and (-webkit-device-pixel-ratio: ${ratio})" />`,
  };
});
await Promise.all(
  links.map(async ({ href, size: [width, height, icon] }) =>
    sharp({ create: { width, height, channels: 3, background: '#2c3fc0' } })
      .composite([{ input: await sharp(square).resize(icon).png().toBuffer() }])
      .png({ palette: true, colours: 64, compressionLevel: 9 })
      .toFile(path.join(out, path.basename(href))),
  ),
);
const page = path.resolve(out, '../../index.html');
const [before, after] = readFileSync(page, 'utf8').split(/(?:\s*<link rel="apple-touch-startup-image"[^>]*>)+/);
const touchIcon = '<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />';
const html = after === undefined ? before! : `${before}${after}`;
writeFileSync(page, html.replace(touchIcon, [touchIcon, ...links.map((link) => link.html)].join('\n    ')));
