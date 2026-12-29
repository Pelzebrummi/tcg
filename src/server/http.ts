import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { z } from 'zod';
import type { ApiError } from '#shared/api.ts';
import { FAULT_MESSAGES, faultOf } from './faults.ts';
import { log } from './log.ts';

/** An error whose German message may be shown to the user. */
export class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const badRequest = (message: string): HttpError => new HttpError(400, 'bad-request', message);
export const notFound = (message = 'Nicht gefunden.'): HttpError => new HttpError(404, 'not-found', message);
export const conflict = (message: string): HttpError => new HttpError(409, 'conflict', message);

/** Validates input from outside. */
export const parse = <T extends z.ZodType>(schema: T, input: unknown): z.output<T> => {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const where = result.error.issues.map((issue) => issue.path.join('.') || 'Anfrage').join(', ');
  throw badRequest(`Ungültige Angaben: ${where}`);
};

/** The answer found no client any more, for example because the iPhone was locked meanwhile. */
const hasLeft = (request: FastifyRequest, error: Error & { code?: string }): boolean =>
  error.code === 'ERR_STREAM_PREMATURE_CLOSE' && request.socket.destroyed;

export const registerErrors = (app: FastifyInstance): void => {
  app.setErrorHandler((error: Error & { statusCode?: number }, request, reply) => {
    const status = error instanceof HttpError ? error.status : (error.statusCode ?? 500);
    const fault = faultOf(error);
    const body: ApiError =
      error instanceof HttpError
        ? { code: error.code, message: error.message }
        : status === 413
          ? { code: 'too-large', message: 'Die Datei ist zu groß.' }
          : status < 500
            ? { code: 'bad-request', message: 'Die Anfrage war ungültig.' }
            : {
                code: 'internal',
                message: fault ? FAULT_MESSAGES[fault] : 'Auf dem Server ist ein Fehler aufgetreten.',
              };
    // 502 stands for a source of pictures that does not deliver. The picture cache logs that once and not per picture.
    if (status >= 500 && status !== 502 && !hasLeft(request, error)) {
      const place = `${request.method} ${request.url.split('?')[0]}`;
      log.error(place, error instanceof HttpError ? error.message : error);
    }
    return reply.status(status).send(body);
  });
};
