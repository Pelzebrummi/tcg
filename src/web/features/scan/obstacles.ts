import type { Obstacle } from './camera.ts';

interface Explanation {
  title: string;
  /** Why there is no picture, and what to do instead. */
  text: string;
  /** Asking again can help. */
  canRetry: boolean;
}

export const OBSTACLES: Record<Obstacle, Explanation> = {
  insecure: {
    title: 'Fotos mit der Kamera-App',
    text: 'Ohne HTTPS darf Kartei die Kamera nicht selbst zeigen, deshalb fotografierst du mit der Kamera-App.',
    canRetry: false,
  },
  denied: {
    title: 'Kamera nicht erlaubt',
    text: 'Kartei darf die Kamera nicht benutzen, deshalb fotografierst du mit der Kamera-App.',
    canRetry: true,
  },
  locked: {
    title: 'Kamera gesperrt',
    text: 'iOS gibt die Kamera gerade nicht frei. Schließe Kartei ganz und öffne sie neu, oder nimm bis dahin die Kamera-App.',
    canRetry: false,
  },
  missing: {
    title: 'Keine Kamera gefunden',
    text: 'Dieses Gerät hat keine Kamera, die Kartei benutzen kann. Du kannst stattdessen Fotos auswählen.',
    canRetry: false,
  },
  busy: {
    title: 'Kein Bild von der Kamera',
    text: 'Vielleicht benutzt gerade eine andere App die Kamera. Fotografiere so lange mit der Kamera-App.',
    canRetry: true,
  },
};
