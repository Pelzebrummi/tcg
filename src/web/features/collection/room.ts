import { useSyncExternalStore } from 'react';

const large = matchMedia('(min-width: 1280px)');
const follow = (listener: () => void) => {
  large.addEventListener('change', listener);
  return () => large.removeEventListener('change', listener);
};

/** Whether the chosen card finds room beside the others. */
export const useRoomBeside = (): boolean => useSyncExternalStore(follow, () => large.matches);
