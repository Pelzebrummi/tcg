import type { ApiError } from '#shared/api.ts';
import { createSignal, createStore } from './store.ts';

/** A request that did not work. `message` is German and may be shown as it is. */
export class ApiFailure extends Error {
  /** HTTP status, 0 without a connection. */
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** The person has to sign in again. */
export const signInNeeded = createSignal();
/** Version of the server, announced with every answer. */
export const serverVersion = createSignal<string>();
/** False after a request found no server, true again after its next answer. */
export const connection = createStore(true);

export interface RequestOptions {
  /** A Blob is sent as it is, anything else as JSON. */
  body?: unknown;
  signal?: AbortSignal;
  /** Milliseconds until the request counts as failed. */
  timeout?: number;
  /**
   * Send again after a lost connection. Always on for reading; for writing only when repeating it is harmless. Changes
   * of the collection are: the server knows them again by the header idempotency-key.
   */
  repeatable?: boolean;
  /** What the server knows it by. For something that is sent once more later, see attempts.ts. */
  requestId?: string;
  /** The browser delivers it even if the page is closed meanwhile. Only for small bodies, 64 KB are the limit. */
  keepalive?: boolean;
  headers?: Record<string, string>;
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Also works over plain HTTP, where crypto.randomUUID does not exist. */
export const newRequestId = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');

/** The sign-in page in front of Kartei lets the browser through but not the app. */
let isShutOut = false;

/** Opens the sign-in page in front of Kartei. From there /api/return leads back into the app. */
const openAccessPage = (): ApiFailure => {
  // The page has just let the browser through, see /api/return. Going there again would never end.
  isShutOut ||= document.cookie.includes('kartei_returned');
  if (!isShutOut) {
    location.assign('/api/return');
    return new ApiFailure(0, 'access-page', 'Die Anmeldung vor Kartei ist abgelaufen.');
  }
  connection.set(false);
  const text = 'Die Anmeldeseite vor Kartei lässt die App nicht durch. Prüfe die Einstellungen von Proxy oder Tunnel.';
  return new ApiFailure(0, 'access-page', text);
};

const unreachable = () =>
  new ApiFailure(0, 'offline', 'Kartei ist gerade nicht erreichbar. Prüfe WLAN oder VPN und versuche es noch einmal.');

const failureOf = async (response: Response): Promise<ApiFailure> => {
  const body = (await response.json().catch(() => null)) as Partial<ApiError> | null;
  const message = body?.message ?? `Der Server ist gerade nicht bereit (Fehler ${response.status}).`;
  return new ApiFailure(response.status, body?.code ?? 'unknown', message);
};

/** Sends a request and answers with the response if it is 2xx or 304. */
export const send = async (method: string, path: string, options: RequestOptions = {}): Promise<Response> => {
  const { body, signal, timeout = 20_000, repeatable = method === 'GET', requestId, keepalive } = options;
  const headers: Record<string, string> = { accept: 'application/json', ...options.headers };
  const raw = body instanceof Blob;
  if (body !== undefined) headers['content-type'] = raw ? body.type : 'application/json';
  if (repeatable && method !== 'GET') headers['idempotency-key'] = requestId ?? newRequestId();
  const init: RequestInit = {
    method,
    headers,
    credentials: 'same-origin',
    cache: 'no-store',
    // An access page in front of the server answers with a redirect, which would otherwise look like broken data.
    redirect: 'manual',
    ...(keepalive && { keepalive }),
    ...(body !== undefined && { body: raw ? body : JSON.stringify(body) }),
  };

  const attempt = async (): Promise<Response> => {
    const limit = AbortSignal.timeout(timeout);
    try {
      return await fetch(path, { ...init, signal: signal ? AbortSignal.any([signal, limit]) : limit });
    } catch (error) {
      if (signal?.aborted) throw error;
      if (limit.aborted) throw new ApiFailure(0, 'timeout', 'Der Server antwortet nicht. Versuche es noch einmal.');
      throw unreachable();
    }
  };

  let response: Response;
  try {
    response = await attempt().catch(async (error: unknown) => {
      // The first request after waking up often meets a connection that no longer exists.
      const lost = error instanceof ApiFailure && error.code === 'offline';
      if (!lost || !repeatable) throw error;
      await pause(400);
      return attempt();
    });
  } catch (error) {
    if (error instanceof ApiFailure) connection.set(false);
    throw error;
  }
  const version = response.headers.get('x-kartei-version');
  if (response.type === 'opaqueredirect' || (response.status === 401 && version === null)) throw openAccessPage();
  // Every answer of Kartei names the version. Errors without it come from a proxy while the server is stopped, or from
  // a server that cannot open the collection after an update.
  connection.set(version !== null || response.status <= 500);
  if (version) {
    isShutOut = false;
    serverVersion.emit(version);
  }
  if (response.ok || response.status === 304) return response;
  const failure = await failureOf(response);
  if (failure.status === 401 && failure.code === 'login-required') signInNeeded.emit();
  throw failure;
};

const json = async <T>(method: string, path: string, options?: RequestOptions): Promise<T> => {
  const response = await send(method, path, options);
  return (response.status === 204 ? undefined : await response.json()) as T;
};

export const api = {
  get: <T>(path: string, options?: RequestOptions) => json<T>('GET', path, options),
  post: <T = void>(path: string, body?: unknown, options?: RequestOptions) =>
    json<T>('POST', path, { ...options, body }),
  put: <T = void>(path: string, body?: unknown, options?: RequestOptions) => json<T>('PUT', path, { ...options, body }),
  patch: <T = void>(path: string, body?: unknown, options?: RequestOptions) =>
    json<T>('PATCH', path, { ...options, body }),
  delete: <T = void>(path: string, options?: RequestOptions) => json<T>('DELETE', path, options),
};

/** Address with query parameters. Empty values are left out. */
export const withQuery = (path: string, values: Record<string, string | number | null | undefined>): string => {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(values)) {
    if (value !== null && value !== undefined && value !== '') query.set(name, String(value));
  }
  const text = query.toString();
  return text ? `${path}?${text}` : path;
};

/**
 * Kartei has looked at the request and said no. After any other failure it may have been carried out all the same: the
 * answer got lost, or a proxy has spoken for a server that is just starting.
 */
export const isRefused = (error: unknown): boolean =>
  error instanceof ApiFailure &&
  error.status >= 400 &&
  error.status < 500 &&
  error.status !== 401 &&
  error.code !== 'unknown';

/** What to tell the person about any error. */
export const messageOf = (error: unknown): string =>
  error instanceof ApiFailure ? error.message : 'Das hat nicht geklappt. Versuche es noch einmal.';
