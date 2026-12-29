const FLIGHT_MS = 360;

/** A photo flies from the frame to its place on the strip, so one sees where it went. */
export const flyTo = (picture: HTMLElement, from: DOMRect): void => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const to = picture.getBoundingClientRect();
  const copy = picture.cloneNode() as HTMLElement;
  Object.assign(copy.style, {
    position: 'fixed',
    zIndex: '25',
    left: `${from.left}px`,
    top: `${from.top}px`,
    width: `${from.width}px`,
    height: `${from.height}px`,
    borderRadius: '4.8% / 3.45%',
    objectFit: 'cover',
    pointerEvents: 'none',
    transformOrigin: '0 0',
  });
  document.body.append(copy);
  const move = `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${to.width / from.width}, ${to.height / from.height})`;
  const flight = copy.animate([{ transform: 'none' }, { transform: move }], {
    duration: FLIGHT_MS,
    easing: 'cubic-bezier(0.32, 0.72, 0, 1)',
  });
  picture.animate([{ opacity: 0 }, { opacity: 0 }], FLIGHT_MS);
  const done = () => copy.remove();
  flight.finished.then(done, done);
};
