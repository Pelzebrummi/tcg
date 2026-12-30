import { useEffect, useRef, useState } from 'react';
import { connection } from '../app/api.ts';
import { askServer } from '../app/update.ts';

/**
 * For a picture from the own server: whether to show it, and what to do when it cannot be loaded. It is tried again
 * once at once, and whenever the server is back.
 */
export const useImage = (address: string | null): [isShown: boolean, onError: () => void] => {
  const [failed, setFailed] = useState<string | null>(null);
  const retried = useRef<string | null>(null);
  useEffect(() => {
    if (failed === null) return;
    const tryAgain = () => setFailed(null);
    // A picture is often the first to notice that the connection is gone. If the server is there, one more try will do.
    if (retried.current !== failed) askServer().then(tryAgain, () => {});
    retried.current = failed;
    return connection.subscribe(() => connection.get() && tryAgain());
  }, [failed]);
  return [address !== null && failed !== address, () => setFailed(address)];
};
