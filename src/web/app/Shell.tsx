import { CameraIcon } from '@phosphor-icons/react/Camera';
import { CardsIcon } from '@phosphor-icons/react/Cards';
import { ChartBarHorizontalIcon } from '@phosphor-icons/react/ChartBarHorizontal';
import { DotsThreeCircleIcon } from '@phosphor-icons/react/DotsThreeCircle';
import { HouseIcon } from '@phosphor-icons/react/House';
import { Component, type MouseEvent, type ReactNode, Suspense, useEffect, useRef } from 'react';
import type { Bootstrap } from '#shared/api.ts';
import { dayOf, formatDay } from '#shared/days.ts';
import { CameraView } from '../features/scan/CameraView.tsx';
import { startWithTab } from '../features/scan/camera.ts';
import { openOutbox } from '../features/scan/outbox.ts';
import { WaitingBadge } from '../features/scan/WaitingBadge.tsx';
import { Button } from '../ui/Button.tsx';
import { cx } from '../ui/cx.ts';
import { EmptyState, Waiting } from '../ui/states.tsx';
import { toast } from '../ui/Toaster.tsx';
import { useAction } from './action.ts';
import { connection, signInNeeded } from './api.ts';
import { forgetScreens } from './memory.ts';
import { BootstrapContext, collectionQuery, forgetEverything, queryClient, useCollection } from './queries.ts';
import { matchPath, type Params, router, usePlace } from './router.ts';
import { ROUTES, type Route, RouteScreen } from './routes.tsx';
import css from './Shell.module.css';
import { isInstalled, useWide } from './screen.ts';
import { useStore } from './store.ts';
import { useSecondTapGuard } from './taps.ts';
import { offerOpenForm } from './unsaved.ts';
import { applyUpdate, updateReady } from './update.ts';

const TABS = [
  { path: '/', label: 'Übersicht', Icon: HouseIcon },
  { path: '/sammlung', label: 'Sammlung', Icon: CardsIcon },
  { path: '/scannen', label: 'Scannen', Icon: CameraIcon, Badge: WaitingBadge },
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
    if (wide) {
      router.tab(path);
      return;
    }
    const isCamera = path === '/scannen';
    // The camera may only be started in a tap.
    if (isCamera) startWithTab();
    router.switchTab(path, isCamera);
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
        {TABS.map(({ path, label, Icon, Badge }) => (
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
              {Badge && (
                <span className={css.badge}>
                  <Badge />
                </span>
              )}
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

const Broken = () => {
  const [isLoading, run] = useAction();
  return (
    <EmptyState
      title="Diese Ansicht lässt sich nicht öffnen"
      text="Deine Sammlung ist davon nicht betroffen."
      action={
        <Button busy={isLoading} onClick={() => run(applyUpdate)}>
          App neu laden
        </Button>
      }
    />
  );
};

/** Keeps the rest of the app usable when one screen breaks or cannot be fetched. */
class Boundary extends Component<{ children: ReactNode; onFail?: () => void }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch() {
    // What the screen remembers may be the reason. Loading the app anew would bring it back.
    forgetScreens();
    this.props.onFail?.();
  }
  override render() {
    return this.state.failed ? <Broken /> : this.props.children;
  }
}

export const Shell = ({ bootstrap }: { bootstrap: Bootstrap }) => {
  const place = usePlace();
  const wide = useWide();
  const hasUpdate = useStore(updateReady);
  const found = findRoute(place.path);
  const root = place.below[0]?.path ?? place.path;
  const active = TABS.some(({ path }) => path === root) ? root : (found?.route.tab ?? null);
  useSecondTapGuard();

  useEffect(() => {
    // The other screens are fetched when the first one is visible.
    const timer = setTimeout(() => {
      for (const { load } of ROUTES) load().catch(() => {});
    }, 800);
    // The session has ended. Nothing of the person stays on the device. After signing in the same screen opens again.
    const stop = signInNeeded.on(() => {
      stop();
      void forgetEverything().finally(() => location.reload());
    });
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, []);

  useEffect(() => {
    // On the home screen the device keeps the stored collection for good, also when space runs out.
    if (isInstalled()) (navigator as Partial<Navigator>).storage?.persist().catch(() => {});
  }, []);

  useEffect(() => void openOutbox(bootstrap.user.id), [bootstrap.user.id]);

  useEffect(() => {
    // Without the collection there would be nothing the form can be about.
    queryClient.ensureQueryData(collectionQuery).then(
      () => offerOpenForm(bootstrap.user.id),
      () => {},
    );
  }, [bootstrap.user.id]);

  const isInSheet = place.sheets.length > 0;
  const isOffered = useRef(false);
  useEffect(() => {
    // Above a sheet the message would cover buttons, and loading anew would lose what is entered there.
    if (!hasUpdate || isInSheet || isOffered.current) return;
    isOffered.current = true;
    toast('Eine neue Version ist bereit.', { action: { label: 'Neu laden', run: applyUpdate }, waits: true });
  }, [hasUpdate, isInSheet]);

  return (
    <BootstrapContext value={bootstrap}>
      <div className={cx(css.shell, wide && css.wide)}>
        {wide && <Navigation active={active} wide user={bootstrap.user.name} />}
        <CameraView isShown={place.path === '/scannen' && !wide} />
        <main>
          <Boundary key={place.key} onFail={found?.route.renew}>
            <Suspense fallback={<Waiting />}>
              {found ? (
                <RouteScreen route={found.route} params={found.params} />
              ) : (
                <EmptyState
                  title="Diese Seite gibt es nicht"
                  text="Vielleicht wurde der Eintrag entfernt oder die Adresse ist unvollständig."
                  action={<Button onClick={() => router.tab('/')}>Zur Übersicht</Button>}
                />
              )}
            </Suspense>
          </Boundary>
        </main>
        {!wide && (
          <div className={css.bottom}>
            <Offline />
            <Navigation active={active} wide={false} user={bootstrap.user.name} />
          </div>
        )}
      </div>
    </BootstrapContext>
  );
};
