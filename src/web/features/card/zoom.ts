export interface Point {
  x: number;
  y: number;
}
export interface Size {
  width: number;
  height: number;
}
/** How the large picture lies on the screen: enlarged, and moved away from the middle by so many pixels. */
export interface View extends Point {
  scale: number;
}

export const WHOLE: View = { scale: 1, x: 0, y: 0 };
export const MOST = 4;

/** Moves the spot of the picture that lies at `from` to `to` and enlarges around it. Measured from the middle. */
export const grab = (view: View, from: Point, to: Point, scale = view.scale): View => ({
  scale,
  x: to.x - ((from.x - view.x) * scale) / view.scale,
  y: to.y - ((from.y - view.y) * scale) / view.scale,
});

/** Where the picture comes to rest: not smaller than the screen allows and without a gap at its edges. */
export const settle = (view: View, picture: Size, room: Size): View => {
  const scale = Math.min(MOST, Math.max(1, view.scale));
  const rest = (offset: number, length: number, space: number) => {
    const spare = Math.max(0, (length * scale - space) / 2);
    return Math.min(spare, Math.max(-spare, offset));
  };
  return { scale, x: rest(view.x, picture.width, room.width), y: rest(view.y, picture.height, room.height) };
};
