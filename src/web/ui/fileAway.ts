/**
 * The picture of a card flies into the "Sammlung" tab, so one sees where it went. Call it before the picture leaves
 * the screen.
 */
export const fileAway = (picture: HTMLElement | null): void => {
  const tab = document.querySelector('nav a[href="/sammlung"] svg');
  if (!picture || !tab?.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const from = picture.getBoundingClientRect();
  const to = tab.getBoundingClientRect();
  if (from.width === 0) return;

  const copy = picture.cloneNode(true) as HTMLElement;
  copy.setAttribute('aria-hidden', 'true');
  Object.assign(copy.style, {
    position: 'fixed',
    zIndex: '60',
    left: `${from.left}px`,
    top: `${from.top}px`,
    width: `${from.width}px`,
    margin: '0',
    pointerEvents: 'none',
    transformOrigin: 'center',
  });
  document.body.append(copy);
  const x = to.left + to.width / 2 - (from.left + from.width / 2);
  const y = to.top + to.height / 2 - (from.top + from.height / 2);
  const flight = copy.animate(
    [
      { transform: 'none', opacity: 1 },
      { transform: `translate(${x * 0.35}px, ${y * 0.3 - 30}px) scale(0.8) rotate(-4deg)`, opacity: 1, offset: 0.35 },
      { transform: `translate(${x}px, ${y}px) scale(0.14)`, opacity: 0.35 },
    ],
    { duration: 560, easing: 'cubic-bezier(0.45, 0, 0.35, 1)' },
  );
  const done = () => copy.remove();
  flight.finished.then(() => {
    done();
    tab.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.28)' }, { transform: 'scale(1)' }], {
      duration: 260,
      easing: 'ease-out',
    });
  }, done);
};
