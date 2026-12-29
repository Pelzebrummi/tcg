import { CameraIcon } from '@phosphor-icons/react/Camera';
import { CardsIcon } from '@phosphor-icons/react/Cards';
import { ChartBarHorizontalIcon } from '@phosphor-icons/react/ChartBarHorizontal';
import { DotsThreeCircleIcon } from '@phosphor-icons/react/DotsThreeCircle';
import { HouseIcon } from '@phosphor-icons/react/House';
import { Component, type MouseEvent, type ReactNode, Suspense, useEffect } from 'react';
import type { Bootstrap } from '#shared/api.ts';
import { dayOf, formatDay } from '#shared/days.ts';
import { Button } from '../ui/Button.tsx';
import { cx } from '../ui/cx.ts';
import { EmptyState, Waiting } from '../ui/states.tsx';
import { toast } from '../ui/Toaster.tsx';
import { connection, signInNeeded } from './api.ts';
import { BootstrapContext, forgetEverything, useCollection } from './queries.ts';
import { matchPath, type Params, router, usePlace } from './router.ts';
import { ROUTES, type Route, RouteScreen } from './routes.tsx';
import css from './Shell.module.css';
import { useWide } from './screen.ts';
import { useStore } from './store.ts';
import { applyUpdate, updateReady } from './update.ts';

const TABS = [
  { path: '/', label: 'Übersicht', Icon: HouseIcon },
  { path: '/sammlung', label: 'Sammlung', Icon: CardsIcon },
  { path: '/scannen', label: 'Scannen', Icon: CameraIcon },
  { path: '/auswertung', label: 'Auswertung', Icon: ChartBarHorizontalIcon },
  { path: '/mehr', label: 'Mehr', Icon: DotsThreeCircleIcon },
];

const findRoute = (path: string): { route: Route; params: Params } | null => {
  for (const route of ROUTES) {
    const params = matchPath(route.path, path);
    if (params) return { route, params };
  }
  return null;
};

/** The main areas: tabs that hang from the page on the phone, a column of dividers on the desktop. */
const Navigation = ({ active, wide, user }: { active: string | null; wide: boolean; user: string }) => {
  const open = (event: MouseEvent, path: string) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    router.tab(path);
  };
  return (
    <nav className={wide ? css.side : css.tabs} aria-label="Bereiche">
      {wide && (
        <div className={css.brand}>
          <img src="/icons/icon.svg" alt="" width={30} height={30} />
          Kartei
        </div>
      )}
      <ul>
        {TABS.map(({ path, label, Icon }) => (
          <li key={path}>
            <a
              href={path}
              className={cx(css.tab, path === active && css.active)}
              aria-current={path === active ? 'page' : undefined}
              draggable={false}
              onClick={(event) => open(event, path)}
            >
              <Icon size={wide ? 20 : 25} weight={path === active ? 'fill' : 'regular'} aria-hidden />
              <span>{label}</span>
            </a>
          </li>
        ))}
      </ul>
      {wide && (
        <div className={css.foot}>
          <Offline />
          {user}
        </div>
      )}
    </nav>
  );
};

const time = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });

/** Tells how old the visible data is while the server cannot be reached. */
const Offline = () => {
  const isConnected = useStore(connection);
  const { updatedAt } = useCollection();
  if (isConnected) return null;
  const day = updatedAt && dayOf(updatedAt);
  const when = !updatedAt
    ? ''
    : day === dayOf(new Date())
      ? `, Stand ${time.format(updatedAt)} Uhr`
      : `, Stand ${formatDay(day!)}`;
  return (
    <p className={css.offline} role="status">
      Nicht verbunden{when}
    </p>
  );
};

/** Keeps the rest of the app usable when one screen breaks. */
class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <EmptyState
        title="Diese Ansicht ist abgestürzt"
        text="Deine Sammlung ist davon nicht betroffen."
        action={<Button onClick={() => location.reload()}>App neu laden</Button>}
      />
    );
  }
}

export const Shell = ({ bootstrap }: { bootstrap: Bootstrap }) => {
  const place = usePlace();
  const wide = useWide();
  const hasUpdate = useStore(updateReady);
  const found = findRoute(place.path);

  useEffect(() => {
    // The other screens are fetched when the first one is visible.
    const timer = setTimeout(() => {
      for (const { load } of ROUTES) load().catch(() => {});
    }, 800);
    // The session has ended. Nothing of the person stays on the device.
    const stop = signInNeeded.on(() => void forgetEverything().then(() => location.replace('/')));
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, []);

  useEffect(() => {
    if (hasUpdate) toast('Eine neue Version ist bereit.', { action: { label: 'Neu laden', run: applyUpdate } });
  }, [hasUpdate]);

  return (
    <BootstrapContext value={bootstrap}>
      <div className={cx(css.shell, wide && css.wide)}>
        {wide && <Navigation active={place.tab ?? found?.route.tab ?? null} wide user={bootstrap.user.name} />}
        <main>
          <Boundary key={place.key}>
            <Suspense fallback={<Waiting />}>
              {found ? (
                <RouteScreen route={found.route} params={found.params} />
              ) : (
                <EmptyState
                  title="Diese Seite gibt es nicht"
                  text="Vielleicht wurde die Karte entfernt oder die Adresse ist unvollständig."
                  action={<Button onClick={() => router.tab('/')}>Zur Übersicht</Button>}
                />
              )}
            </Suspense>
          </Boundary>
        </main>
        {!wide && (
          <div className={css.bottom}>
            <Offline />
            <Navigation active={place.tab ?? found?.route.tab ?? null} wide={false} user={bootstrap.user.name} />
          </div>
        )}
      </div>
    </BootstrapContext>
  );
};
