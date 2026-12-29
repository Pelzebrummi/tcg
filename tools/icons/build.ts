// Draws the app icon. Run once after a change: node tools/icons/build.ts
// iOS never updates the icon of an installed app, so changes only reach new installations.
import { mkdirSync, writeFileSync } from 'node:fs';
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
