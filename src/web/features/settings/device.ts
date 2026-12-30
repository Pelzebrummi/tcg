/** What the browser tells about this device. */
export interface DeviceFacts {
  kind: 'ios' | 'android' | 'desktop';
  isSecure: boolean;
  hasCamera: boolean;
  startsOffline: boolean;
  /** Opened from the home screen, without the bars of the browser. */
  isInstalled: boolean;
  /** Null when the browser does not tell. `isKept`: the browser may not clear it when space runs out. */
  storage: { used: number; isKept: boolean } | null;
  appVersion: string;
  /** Null without an answer of the server. */
  serverVersion: string | null;
}

export interface Check {
  id: string;
  title: string;
  /** todo: there is something to do. none: missing, and that does not matter here. */
  state: 'ok' | 'todo' | 'none';
  /** What it means, and what to do about it. */
  text: string;
}
type Result = Pick<Check, 'state' | 'text'>;

const ok = (text: string): Result => ({ state: 'ok', text });
const todo = (text: string): Result => ({ state: 'todo', text });
const none = (text: string): Result => ({ state: 'none', text });

/** 1.4.0+3f2a1b7 becomes 1.4.0 (3f2a1b7). */
export const versionText = (version: string): string => version.replace(/\+(.+)$/, ' ($1)');

const megabytes = new Intl.NumberFormat('de-DE', { style: 'unit', unit: 'megabyte', maximumFractionDigits: 0 });

const camera = ({ kind, isSecure, hasCamera }: DeviceFacts): Result => {
  if (!isSecure)
    return todo('Ein Live-Bild gibt es nur mit der sicheren Verbindung. Einzelne Fotos aufnehmen kannst du trotzdem.');
  if (!hasCamera)
    return kind === 'desktop'
      ? none('Dieser Computer hat keine. Fotos kannst du beim Scannen hineinziehen oder auswählen.')
      : todo('Der Browser findet keine. Beim Scannen kannst du ein Foto auswählen.');
  return ok(
    kind === 'ios'
      ? 'Bereit. iOS fragt nach jedem Neustart der App noch einmal um Erlaubnis.'
      : 'Bereit. Beim ersten Scannen fragt der Browser um Erlaubnis.',
  );
};

const homeScreen = ({ kind, isInstalled }: DeviceFacts): Result => {
  if (isInstalled) return ok('Kartei läuft als eigene App.');
  if (kind === 'desktop') return none('Am Computer nicht nötig.');
  return todo(
    kind === 'ios'
      ? 'Tippe in Safari auf „Teilen“ und dann auf „Zu Home-Bildschirm hinzufügen“. Neuere Versionen zeigen das erst nach „Mehr anzeigen“. Danach startet Kartei wie jede andere App.'
      : 'Wähle im Menü des Browsers „App installieren“. Danach startet Kartei wie jede andere App.',
  );
};

const version = ({ appVersion, serverVersion }: DeviceFacts): Result => {
  const app = versionText(appVersion);
  if (serverVersion === null) return ok(`Die App hat Version ${app}.`);
  if (serverVersion === appVersion) return ok(`App und Server haben Version ${app}.`);
  return todo(`Die App hat noch Version ${app}, der Server schon ${versionText(serverVersion)}.`);
};

/** Goes through everything that decides how well the app works on this device. */
export const checkDevice = (facts: DeviceFacts): Check[] => {
  const { isSecure, startsOffline, storage } = facts;
  const checks: Check[] = [
    {
      id: 'secure',
      title: 'Sichere Verbindung',
      ...(isSecure
        ? ok('Der Browser erlaubt Kamera und Start ohne Server.')
        : todo(
            'Öffne Kartei über eine Adresse mit https://, zum Beispiel mit Tailscale. Nur dann erlaubt der Browser Kamera und Start ohne Server.',
          )),
    },
    { id: 'camera', title: 'Kamera', ...camera(facts) },
    {
      id: 'offline',
      title: 'Start ohne Server',
      ...(startsOffline
        ? ok('Auch ohne Verbindung öffnet sich Kartei und zeigt deine Sammlung.')
        : todo(
            isSecure
              ? 'Ist noch nicht eingerichtet. Schließe Kartei und öffne sie noch einmal.'
              : 'Geht nur mit der sicheren Verbindung.',
          )),
    },
    { id: 'installed', title: 'Auf dem Home-Bildschirm', ...homeScreen(facts) },
  ];
  if (storage) {
    const amount = storage.used < 1e6 ? 'weniger als 1\u00a0MB' : megabytes.format(storage.used / 1e6);
    const used = `Kartei belegt hier ${amount}. `;
    const text = storage.isKept
      ? 'Das Gerät hebt die Kopie deiner Sammlung dauerhaft auf.'
      : 'Wird der Platz knapp, darf das Gerät die Kopie deiner Sammlung löschen. Auf dem Server bleibt alles.';
    checks.push({ id: 'storage', title: 'Speicher', ...ok(used + text) });
  }
  return [...checks, { id: 'version', title: 'Version', ...version(facts) }];
};
