import { usePlace } from './router.ts';

/** The pages about a card are opened from many places. The button only names one when there is nothing to go back to. */
export const useBack = () => {
  const { below } = usePlace();
  return { to: '/sammlung', label: below.length > 0 ? 'Zurück' : 'Sammlung' };
};
