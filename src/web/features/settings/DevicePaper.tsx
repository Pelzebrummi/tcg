import { CheckIcon } from '@phosphor-icons/react/Check';
import { MinusIcon } from '@phosphor-icons/react/Minus';
import { WarningIcon } from '@phosphor-icons/react/Warning';
import { useQuery } from '@tanstack/react-query';
import { isInstalled } from '../../app/screen.ts';
import { useStore } from '../../app/store.ts';
import { applyUpdate, updateReady } from '../../app/update.ts';
import { List, Row } from '../../ui/List.tsx';
import { Paper } from '../../ui/Paper.tsx';
import { type Check, checkDevice, type DeviceFacts } from './device.ts';
import css from './settings.module.css';

const readKind = (): DeviceFacts['kind'] => {
  const { userAgent, maxTouchPoints } = navigator;
  // An iPad calls itself a Mac.
  if (/iPhone|iPad/.test(userAgent) || (userAgent.includes('Macintosh') && maxTouchPoints > 1)) return 'ios';
  return userAgent.includes('Android') ? 'android' : 'desktop';
};

/** Without HTTPS most of these objects do not exist, whatever their types say. */
const readDevice = async (): Promise<Omit<DeviceFacts, 'serverVersion'>> => {
  const { mediaDevices, storage, serviceWorker } = navigator as Partial<Navigator>;
  // Lists the kinds of devices without asking for permission.
  const devices = (await mediaDevices?.enumerateDevices().catch(() => [])) ?? [];
  const estimate = await storage?.estimate().catch(() => undefined);
  return {
    kind: readKind(),
    isSecure: isSecureContext,
    hasCamera: devices.some(({ kind }) => kind === 'videoinput'),
    startsOffline: Boolean(serviceWorker?.controller),
    isInstalled: isInstalled(),
    storage: storage && estimate ? { used: estimate.usage ?? 0, isKept: await storage.persisted() } : null,
    appVersion: __VERSION__,
  };
};

const deviceQuery = { queryKey: ['device'], queryFn: readDevice, staleTime: 0 };

const SIGNS: Record<Check['state'], { word: string; icon: typeof CheckIcon }> = {
  ok: { word: 'In Ordnung', icon: CheckIcon },
  todo: { word: 'Zu tun', icon: WarningIcon },
  none: { word: 'Nicht nötig', icon: MinusIcon },
};

/** What works on this device and what to do about the rest. */
export const DevicePaper = ({ serverVersion }: { serverVersion: string | null }) => {
  const { data: facts } = useQuery(deviceQuery);
  const hasUpdate = useStore(updateReady);
  return (
    <Paper title="Dieses Gerät">
      <List>
        {facts &&
          checkDevice({ ...facts, serverVersion }).map(({ id, title, state, text }) => {
            const { word, icon: Icon } = SIGNS[state];
            const canLoad = id === 'version' && hasUpdate;
            return (
              <Row
                key={id}
                leading={
                  <span className={css[state]}>
                    <Icon size={20} weight={state === 'todo' ? 'fill' : 'bold'} aria-hidden />
                    <span className="visually-hidden">{word}</span>
                  </span>
                }
                title={title}
                detail={text}
                value={canLoad ? <span className={css.action}>Neu laden</span> : undefined}
                onClick={canLoad ? applyUpdate : undefined}
              />
            );
          })}
      </List>
    </Paper>
  );
};
