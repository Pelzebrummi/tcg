import type { FastifyInstance, FastifyReply } from 'fastify';
import type { SavedReport } from '#shared/api.ts';
import { reportFields } from '#shared/report/fields.ts';
import { idInput, read as readParams } from '../collection/input.ts';
import type { AppContext } from '../context.ts';
import { HttpError } from '../http.ts';
import { exportReport } from './export.ts';
import { attachment } from './file-name.ts';
import { exportInput, read, reportChange, reportInput } from './input.ts';
import { createSavedReports } from './service.ts';

/** Aborts when the client goes away before it has the whole answer. */
const untilGone = ({ raw }: FastifyReply): AbortSignal => {
  const controller = new AbortController();
  raw.once('close', () => controller.abort(new HttpError(499, 'cancelled', 'Die Anfrage wurde abgebrochen.')));
  return controller.signal;
};

/** /api/reports */
export const registerReports = (app: FastifyInstance, ctx: AppContext): void => {
  const fields = reportFields(ctx.games.map(({ meta }) => meta));
  const reports = createSavedReports(ctx);

  app.get('/api/reports', async (request): Promise<SavedReport[]> => reports.list(request.user.id));
  app.post(
    '/api/reports',
    async (request): Promise<SavedReport> => reports.create(request.user.id, read(reportInput, request.body)),
  );
  app.patch(
    '/api/reports/:id',
    async (request): Promise<SavedReport> =>
      reports.change(request.user.id, readParams(idInput, request.params).id, read(reportChange, request.body)),
  );
  app.delete('/api/reports/:id', async (request, reply) => {
    reports.remove(request.user.id, readParams(idInput, request.params).id);
    return reply.status(204).send();
  });

  app.post('/api/reports/export', async (request, reply) => {
    const wanted = read(exportInput, request.body);
    const { name, type, body } = await exportReport(ctx, fields, request.user.id, wanted, untilGone(reply));
    return reply
      .header('content-disposition', attachment(name))
      .header('cache-control', 'no-store')
      .type(type)
      .send(body);
  });
};
