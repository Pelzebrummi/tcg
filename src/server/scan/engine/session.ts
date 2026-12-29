import { InferenceSession } from 'onnxruntime-node';

/**
 * Sessions share the cores with each other. Without `allow_spinning: 0` the waiting threads of one session would keep
 * the cores busy for the next one, which made a scan up to seven times slower. The memory arena is off, because
 * it keeps the largest size ever needed for each of the many picture sizes.
 */
export const openSession = (model: string | Uint8Array, threads: number): Promise<InferenceSession> => {
  const options: InferenceSession.SessionOptions = {
    executionProviders: ['cpu'],
    intraOpNumThreads: threads,
    interOpNumThreads: 1,
    enableCpuMemArena: false,
    logSeverityLevel: 3,
    extra: { session: { intra_op: { allow_spinning: '0' } } },
  };
  return typeof model === 'string' ? InferenceSession.create(model, options) : InferenceSession.create(model, options);
};
