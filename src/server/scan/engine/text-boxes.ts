export type Point = readonly [x: number, y: number];
/** Corners clockwise from the top left, in pixels of the map. */
export type Box = readonly [Point, Point, Point, Point];

/** Probability per pixel that it belongs to a line of text. */
export interface TextMap {
  values: Float32Array;
  width: number;
  height: number;
}

// Tuned for small numbers on cards: lower than the defaults of PP-OCR.
const PIXEL = 0.2;
const LINE = 0.45;
const GROW = 1.4;
const THINNEST = 3;

/** A rectangle in any direction: centre, unit vector along it, half its length and half its thickness. */
interface Bar {
  x: number;
  y: number;
  dx: number;
  dy: number;
  along: number;
  across: number;
}

const cross = (o: Point, a: Point, b: Point): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

const halfHull = (points: Iterable<Point>): Point[] => {
  const hull: Point[] = [];
  for (const point of points) {
    while (hull.length > 1 && cross(hull.at(-2)!, hull.at(-1)!, point) <= 0) hull.pop();
    hull.push(point);
  }
  return hull.slice(0, -1);
};

/** The smallest rectangle around the points. One of its sides always lies on a side of the convex hull. */
const smallestBar = (points: Point[]): Bar | null => {
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const hull = [...halfHull(points), ...halfHull(points.toReversed())];
  let best: Bar | null = null;
  hull.forEach((from, i) => {
    const to = hull[(i + 1) % hull.length]!;
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    if (length === 0) return;
    const dx = (to[0] - from[0]) / length;
    const dy = (to[1] - from[1]) / length;
    let [low, high, near, far] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const [x, y] of hull) {
      const along = x * dx + y * dy;
      const across = y * dx - x * dy;
      low = Math.min(low, along);
      high = Math.max(high, along);
      near = Math.min(near, across);
      far = Math.max(far, across);
    }
    if (best && (high - low) * (far - near) >= 4 * best.along * best.across) return;
    const along = (low + high) / 2;
    const across = (near + far) / 2;
    best = {
      x: along * dx - across * dy,
      y: along * dy + across * dx,
      dx,
      dy,
      along: (high - low) / 2,
      across: (far - near) / 2,
    };
  });
  return best;
};

/** The outermost pixels per row are enough to know the outline of an area. */
const outlines = ({ values, width, height }: TextMap): Point[][] => {
  const seen = new Uint8Array(values.length);
  const areas: Point[][] = [];
  const stack: number[] = [];
  for (let first = 0; first < values.length; first++) {
    if (seen[first] || values[first]! <= PIXEL) continue;
    const rows = new Map<number, [left: number, right: number]>();
    seen[first] = 1;
    stack.push(first);
    for (let at = stack.pop(); at !== undefined; at = stack.pop()) {
      const x = at % width;
      const y = (at - x) / width;
      const row = rows.get(y);
      if (!row) rows.set(y, [x, x]);
      else if (x < row[0]) row[0] = x;
      else if (x > row[1]) row[1] = x;
      for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++)
        for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
          const next = ny * width + nx;
          if (seen[next] || values[next]! <= PIXEL) continue;
          seen[next] = 1;
          stack.push(next);
        }
    }
    areas.push(
      [...rows].flatMap(([y, [left, right]]): Point[] => [
        [left, y],
        [right, y],
      ]),
    );
  }
  return areas;
};

const corners = ({ x, y, dx, dy, along, across }: Bar): Point[] =>
  [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([a, b]): Point => [x + a! * along * dx - b! * across * dy, y + a! * along * dy + b! * across * dx]);

const meanInside = ({ values, width, height }: TextMap, bar: Bar): number => {
  const all = corners(bar);
  const xs = all.map(([x]) => x);
  const ys = all.map(([, y]) => y);
  let sum = 0;
  let count = 0;
  for (let y = Math.max(0, Math.floor(Math.min(...ys))); y <= Math.min(height - 1, Math.max(...ys)); y++)
    for (let x = Math.max(0, Math.floor(Math.min(...xs))); x <= Math.min(width - 1, Math.max(...xs)); x++) {
      if (Math.abs((x - bar.x) * bar.dx + (y - bar.y) * bar.dy) > bar.along + 0.5) continue;
      if (Math.abs((y - bar.y) * bar.dx - (x - bar.x) * bar.dy) > bar.across + 0.5) continue;
      sum += values[y * width + x]!;
      count++;
    }
  return count === 0 ? 0 : sum / count;
};

const inReadingOrder = (points: Point[]): Box => {
  const byX = points.toSorted((a, b) => a[0] - b[0]);
  const [topLeft, bottomLeft] = byX.slice(0, 2).sort((a, b) => a[1] - b[1]);
  const [topRight, bottomRight] = byX.slice(2).sort((a, b) => a[1] - b[1]);
  return [topLeft!, topRight!, bottomRight!, bottomLeft!];
};

/** The lines of text in the answer of the finder. */
export const findBoxes = (map: TextMap): Box[] =>
  outlines(map).flatMap((outline) => {
    const bar = smallestBar(outline);
    if (!bar || Math.min(bar.along, bar.across) * 2 < THINNEST || meanInside(map, bar) < LINE) return [];
    const grow = (4 * bar.along * bar.across * GROW) / (4 * (bar.along + bar.across));
    return [inReadingOrder(corners({ ...bar, along: bar.along + grow, across: bar.across + grow }))];
  });
