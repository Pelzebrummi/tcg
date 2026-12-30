import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
const build = process.env.KARTEI_BUILD;
/** The files that describe what the app keeps of the server's answers for the next start. */
const shapes = ['api', 'card', 'game', 'report/config'].map((name) =>
  readFileSync(`src/shared/${name}.ts`, 'utf8').replaceAll('\r', ''),
);

export default defineConfig({
  root: 'src/web',
  build: {
    outDir: '../../dist',
    emptyOutDir: true,
    target: 'es2023',
    chunkSizeWarningLimit: 700,
    // WebKit applies new styles only when no others are on their way. A screen that comes while the others are being
    // fetched would be drawn without its own.
    cssCodeSplit: false,
  },
  server: {
    port: 5173, // The server compares the address the browser used with its own, so the host stays as it is.
    proxy: { '/api': { target: `http://localhost:${process.env.KARTEI_PORT ?? 4280}`, changeOrigin: false } },
  },
  define: {
    // Must read exactly like the version in src/server/config.ts, because the app compares the two.
    __VERSION__: JSON.stringify(build ? `${version}+${build.slice(0, 7)}` : version),
    __DATA_SHAPE__: JSON.stringify(createHash('sha256').update(shapes.join()).digest('hex').slice(0, 12)),
  },
  plugins: [
    react(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: '.',
      filename: 'sw.ts',
      injectRegister: false,
      useCredentials: true,
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,woff2,svg,png}'],
        // iOS fetches the one it needs at the installation.
        globIgnores: ['icons/start-*.png'],
      },
      manifest: {
        id: '/',
        name: 'Kartei',
        short_name: 'Kartei',
        description: 'Meine Kartensammlung',
        lang: 'de',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#dfe3e0',
        theme_color: '#dfe3e0',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [{ name: 'Karte scannen', url: '/scannen' }],
      },
    }),
  ],
});
