import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from '../ui/Toaster.tsx';
import { messageOf } from './api.ts';

/**
 * For buttons that talk to the server: `const [isSaving, run] = useAction()`, then `onClick={() => run(save)}` and
 * `busy={isSaving}`. A second tap while the first is running does nothing, and a failure is shown as a message.
 */
export const useAction = (): [isRunning: boolean, run: (work: () => Promise<unknown>) => Promise<void>] => {
  // The state only changes with the next picture on screen. Two quick taps would both get through without the ref.
  const running = useRef(false);
  const mounted = useRef(true);
  const [isRunning, setRunning] = useState(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const run = useCallback(async (work: () => Promise<unknown>) => {
    if (running.current) return;
    running.current = true;
    setRunning(true);
    try {
      await work();
    } catch (error) {
      toast(messageOf(error), { kind: 'error' });
    } finally {
      running.current = false;
      if (mounted.current) setRunning(false);
    }
  }, []);
  return [isRunning, run];
};
