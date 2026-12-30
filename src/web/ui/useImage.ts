import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { connection } from '../app/api.ts';
import { askServer } from '../app/update.ts';

/**
 * For a picture from the own server: whether to show it, what to do when it cannot be loaded, and whether that has
 * happened before. It is tried again once at once, and whenever the server is back.
 */
export const useImage = (address: string | null): [isShown: boolean, onError: () => void, hasFailed: boolean] => {
  const [failure, setFailure] = useState<{ address: string | null; isFirst: boolean; isRetried: boolean } | null>(null);
  const own = failure?.address === address ? failure : null;
  useEffect(() => {
    if (!failure || failure.isRetried) return;
    const tryAgain = () => setFailure((now) => (now === failure ? { ...now, isRetried: true } : now));
    // A picture is often the first to notice that the connection is gone. If the server is there, one more try will do.
    if (failure.isFirst) askServer().then(tryAgain, () => {});
    return connection.subscribe(() => connection.get() && tryAgain());
  }, [failure]);
  return [
    address !== null && (own?.isRetried ?? true),
    // At once, or iOS draws a question mark until React has rendered.
    () => flushSync(() => setFailure({ address, isFirst: !own, isRetried: false })),
    own !== null,
  ];
};
