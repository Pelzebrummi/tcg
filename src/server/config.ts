import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

export interface Config {
  /** Everything that must survive an update lives below this folder. */
  dataDir: string;
  port: number;
  version: string;
  /** Folder of the built web app. */
  webDir: string;
}

export const ROOT = path.resolve(import.meta.dirname, '../..');

const packageVersion = (): string =>
  (JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as { version: string }).version;

/** Works without any environment variable. KARTEI_BUILD is baked into the image. */
export const loadConfig = (env: NodeJS.ProcessEnv = process.env): Config => {
  const port = Number(env.KARTEI_PORT ?? 4280);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error(`KARTEI_PORT ist keine Portnummer: ${env.KARTEI_PORT}`);
  return {
    dataDir: path.resolve(env.KARTEI_DATA ?? path.join(ROOT, 'data')),
    port,
    version: env.KARTEI_BUILD ? `${packageVersion()}+${env.KARTEI_BUILD.slice(0, 7)}` : packageVersion(),
    webDir: path.resolve(env.KARTEI_WEB ?? path.join(ROOT, 'dist')),
  };
};

/** Fixed places below the data folder. */
export const paths = (dataDir: string) => ({
  appDb: path.join(dataDir, 'app.db'),
  catalogDb: path.join(dataDir, 'catalog.db'),
  backups: path.join(dataDir, 'backups'),
  photos: path.join(dataDir, 'photos'),
  scans: path.join(dataDir, 'scans'),
  /** Photos the present database does not mention, see tidy(). */
  oldPhotos: path.join(dataDir, 'photos-alt'),
  models: path.join(dataDir, 'models'),
  images: path.join(dataDir, 'cache', 'images'),
  downloads: path.join(dataDir, 'cache', 'downloads'),
});

export type Paths = ReturnType<typeof paths>;

export const createFolders = (p: Paths): void => {
  for (const dir of [p.backups, p.photos, p.scans, p.oldPhotos, p.models, p.images, p.downloads])
    mkdirSync(dir, { recursive: true });
};
