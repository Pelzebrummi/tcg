import { type ComponentType, lazy, useState } from 'react';
import type { Params } from './router.ts';

type Screen = ComponentType<Params>;

export interface Route {
  path: string;
  /** Tab that is marked when the app was started with an address that is no tab itself. */
  tab: string;
  load: () => Promise<void>;
  /** To be called when the screen could not be fetched. For React it has failed for good, now the next visit tries again. */
  renew: () => void;
  loaded: Screen | null;
  Later: Screen;
}

/**
 * Screens are separate files so the app starts quickly. All of them are fetched right after the start, and a screen
 * that is already there appears without a pause.
 */
export const route = (path: string, tab: string, open: () => Promise<{ default: ComponentType<never> }>): Route => {
  const load = async () => {
    entry.loaded = (await open()).default as Screen;
  };
  const later = (): Screen =>
    lazy(async () => {
      await load();
      return { default: entry.loaded! };
    });
  const renew = () => {
    entry.Later = later();
  };
  const entry: Route = { path, tab, load, renew, loaded: null, Later: later() };
  return entry;
};

/** Every screen of the app. Parts of the address that start with : or * arrive as props of the same name. */
export const ROUTES: readonly Route[] = [
  route('/', '/', () => import('../features/overview/OverviewScreen.tsx')),
  route('/sammlung', '/sammlung', () => import('../features/collection/CollectionScreen.tsx')),
  route('/sammlung/:id', '/sammlung', () => import('../features/collection/EntryScreen.tsx')),
  route('/karte/*printKey', '/sammlung', () => import('../features/card/CardScreen.tsx')),
  route('/suchen', '/sammlung', () => import('../features/catalog/SearchScreen.tsx')),
  route('/suchen/fuer/:entryId', '/sammlung', () => import('../features/catalog/AssignScreen.tsx')),
  route('/suchen/karte/:lang/*printKey', '/sammlung', () => import('../features/card/CardScreen.tsx')),
  route('/suchen/eigene', '/sammlung', () => import('../features/catalog/ManualCardScreen.tsx')),
  route('/sets', '/sammlung', () => import('../features/catalog/SetsScreen.tsx')),
  route('/sets/*setKey', '/sammlung', () => import('../features/catalog/SetScreen.tsx')),
  route('/scannen', '/scannen', () => import('../features/scan/ScanScreen.tsx')),
  route('/auswertung', '/auswertung', () => import('../features/reports/ReportsScreen.tsx')),
  route('/auswertung/ansicht/:view', '/auswertung', () => import('../features/reports/ReportsScreen.tsx')),
  route('/mehr', '/mehr', () => import('../features/settings/MoreScreen.tsx')),
  route('/mehr/einstellungen', '/mehr', () => import('../features/settings/SettingsScreen.tsx')),
  route('/mehr/konto', '/mehr', () => import('../features/settings/AccountScreen.tsx')),
  route('/mehr/daten', '/mehr', () => import('../features/settings/StatusScreen.tsx')),
  route('/mehr/quellen', '/mehr', () => import('../features/settings/SourcesScreen.tsx')),
];

/** Shows the screen of a route. Give it a new key for every place, so that no state is carried over. */
export const RouteScreen = ({ route: { loaded, Later }, params }: { route: Route; params: Params }) => {
  const [Component] = useState(() => loaded ?? Later);
  return <Component {...params} />;
};
