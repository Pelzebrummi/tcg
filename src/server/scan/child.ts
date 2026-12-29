import { openEngine } from './engine/engine.ts';
import { PhotoError } from './engine/photo.ts';
import type { Reply, Request, Setup } from './engine/protocol.ts';

// The recognition process, started by client.ts.

const send = (reply: Reply): Promise<void> =>
  new Promise((resolve) => {
    // Fails only when the server is gone, and then this process ends too.
    process.send?.(reply, () => resolve());
  });
const detail = (error: unknown): string => (error instanceof Error ? (error.stack ?? error.message) : String(error));

process.on('disconnect', () => process.exit(0));

const setup = JSON.parse(process.argv[2]!) as Setup;
const engine = await openEngine(setup, setup.threads).catch(async (error: unknown) => {
  await send({ type: 'failed', message: detail(error) });
  process.exit(1);
});

process.on('message', async (request: Request) => {
  const { id } = request;
  try {
    const value =
      request.type === 'recognise'
        ? await engine.recognise(request.file, request.preferredLang)
        : await engine.fingerprint(request.file);
    await send({ type: 'answer', id, value });
  } catch (error) {
    if (error instanceof PhotoError) await send({ type: 'refused', id, message: error.message });
    else await send({ type: 'error', id, message: detail(error) });
  }
});
await send({ type: 'ready' });
