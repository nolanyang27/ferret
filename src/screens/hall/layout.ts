/** Where every order hangs. The 3D picture and the plain one share this, so they show the same thing. */
import type { Wall } from '../wall-types';

export const WIDE = 24, DEEP = 17, TOP = 3.1;

export interface Spot { x: number; z: number; seed: number; /** 0 in the middle of its peak, 1 at the rim. */ far: number }
export interface Hung { spots: Spot[]; /** Which order hangs at each spot. */ order: Uint32Array; /** The most any order takes. */ top: number }

/** One peak for each mix of deals. The orders that take the most hang where the peak is deepest. */
export function hang(wall: Wall): Hung {
  const { lost, row, rows } = wall, n = lost.length;
  const inRow = rows.map(() => [] as number[]);
  row.forEach((r, i) => inRow[r]!.push(i));
  const cells = grid(n), at = peaks(inRow.map((o) => o.length), inRow.map((o) => o.reduce((a, i) => Math.max(a, lost[i]!), 0)));
  const home = share(cells, at, inRow.map((o) => o.length));
  const spots: Spot[] = [], order = new Uint32Array(n);
  inRow.forEach((orders, r) => {
    const [cx, cz] = at[r]!, off = (c: number) => Math.hypot(cells[c]![0] - cx, cells[c]![1] - cz);
    const mine = home[r]!.sort((a, b) => off(a) - off(b));
    orders.sort((a, b) => lost[b]! - lost[a]! || a - b).forEach((o, j) => {
      const [x, z] = cells[mine[j]!]!;
      order[spots.length] = o;
      spots.push({ x, z, seed: (o % 4096) / 41.3 + 0.17, far: Math.sqrt(j / orders.length) });
    });
  });
  return { spots, order, top: lost.reduce((a, b) => Math.max(a, b), 1) };
}

const part = (x: number) => x - Math.floor(x);
/** The same little random number the shader uses. */
export const chance = (p: number) => { let v = part(p * 0.1031); v *= v + 33.33; v *= v + v; return part(v); };
/** How long the paper of an honest order is. Everything below that is money taken. */
export const fairLength = (seed: number) => 0.75 + 0.5 * chance(seed * 3.7);
export const extraLength = (share: number) => (share > 0 ? 0.15 + 4.6 * share ** 1.35 : 0);

/** Evenly spread places on the ceiling, a little off the grid like anything hung by hand. */
function grid(n: number): [number, number][] {
  const step = Math.sqrt((WIDE * DEEP) / n), across = Math.round(WIDE / step), out: [number, number][] = [];
  const r = (i: number) => part(Math.sin(i * 127.1) * 43758.5453) - 0.5;
  for (let i = 0; i < n; i++) {
    const x = i % across, z = Math.floor(i / across);
    out.push([(x + (z % 2) * 0.5 - across / 2 + r(i) * 0.55) * step, (z - n / across / 2 + r(i + 0.5) * 0.55) * step]);
  }
  return out;
}

/** The deepest peaks hang where the page has room for them, and none hides another. */
function peaks(sizes: number[], worst: number[]): [number, number][] {
  const free: [number, number][] = [[4.6, 1.2], [-1.4, -3.4], [9.2, -3.6], [-7.6, -5.6], [3.2, -6.6], [-6.5, 3.4], [9.5, 5]];
  const at: [number, number][] = [];
  sizes.map((_, i) => i).sort((a, b) => worst[b]! - worst[a]! || sizes[b]! - sizes[a]!).forEach((r, i) => { at[r] = free[i % free.length]!; });
  return at;
}

/** Gives every place on the ceiling to one mix of deals, so that each mix gets exactly as many as it has orders. */
function share(cells: [number, number][], at: [number, number][], sizes: number[]): number[][] {
  const n = cells.length, m = at.length, weight = new Float64Array(m), far = new Float64Array(n * m), home = new Uint8Array(n);
  cells.forEach(([x, z], c) => at.forEach(([a, b], r) => { far[c * m + r] = (x - a) ** 2 + (z - b) ** 2; }));
  for (let turn = 0; turn < 60; turn++) {
    const count = new Uint32Array(m);
    for (let c = 0; c < n; c++) {
      let best = 0;
      for (let r = 1; r < m; r++) if (far[c * m + r]! - weight[r]! < far[c * m + best]! - weight[best]!) best = r;
      home[c] = best; count[best]!++;
    }
    sizes.forEach((s, r) => { weight[r]! += ((s - count[r]!) / n) * WIDE * DEEP * 0.22; });
  }
  const got = sizes.map(() => [] as number[]);
  home.forEach((r, c) => got[r]!.push(c));
  // The last few go wherever there is still room.
  const spare = got.flatMap((g, r) => (g.length > sizes[r]! ? g.sort((a, b) => far[a * m + r]! - far[b * m + r]!).splice(sizes[r]!) : []));
  got.forEach((g, r) => { while (g.length < sizes[r]!) g.push(spare.pop()!); });
  return got;
}

/** Where the camera stands for each part of a run: x, y, z, then what it looks at, then how wide it sees. */
export type Shot = 'front' | 'hunt' | 'read' | 'work' | 'done' | 'turn';
export type View = [number, number, number, number, number, number, number];
export const VIEWS: Record<'wide' | 'tall', Record<Shot, View>> = {
  wide: { front: [-1.5, -2, 14.5, 2.2, -0.15, 0, 42], hunt: [0.6, -2.5, 12.6, -0.6, 0.35, 0, 50], read: [-1.9, -2.2, 13.8, 2, -0.1, 0, 42], work: [-1.4, -2.2, 14.2, -0.4, -0.55, 0, 46], done: [-1.6, -2.4, 11.5, 0.4, 0.2, 0, 56], turn: [1.4, -2.3, 14.5, 1.4, 0, 0, 34] },
  tall: { front: [1.2, -1.6, 17, 1.4, -1.2, 0, 46], hunt: [2.4, -2.2, 14.5, 2.2, 0.2, 0, 50], read: [1.2, -1.8, 16, 1.4, -0.4, 0, 46], work: [2.6, -2.2, 16.5, 2.4, 0.3, 0, 44], done: [2.6, -2.2, 14.5, 2.4, 0.5, 0, 48], turn: [2.6, -2.2, 16.5, 2.4, 0.3, 0, 40] },
};
/** Where the readable receipt hangs on the screen: middle, lower edge, height (all as a share of the screen), distance and turn. */
export type Place = [number, number, number, number, number];
export const PLACES: Record<'wide' | 'tall', Record<Shot, Place>> = {
  wide: { front: [0.825, 0.86, 0.98, 5.4, -0.42], hunt: [0.84, 0.8, 0.86, 5.4, -0.42], read: [0.73, 0.95, 1.14, 5, -0.13], work: [0.8, 0.6, 0.62, 5.4, -0.3], done: [0.8, 0.6, 0.62, 5, -0.3], turn: [0.8, 0.95, 0.95, 5.4, -0.3] },
  tall: { front: [0.68, 0.475, 0.4, 4.6, -0.3], hunt: [0.7, 0.44, 0.62, 4.6, -0.3], read: [0.5, 0.88, 1.05, 4.6, -0.12], work: [0.5, 0.9, 1.05, 4.6, -0.14], done: [0.5, 0.9, 1.05, 4.6, -0.14], turn: [0.6, 0.95, 1, 4.6, -0.2] },
};
/** A tablet held upright shows its first screen the way a phone does, so the receipt fits. */
export const shapeOf = (w: number, h: number) => (w > 700 && w >= h ? 'wide' : 'tall');

/** Where the receipt hangs. On a short phone it shrinks, so its first line stays clear of the bar at the top. */
export function placeFor(shape: 'wide' | 'tall', shot: Shot, h: number): Place {
  const [x, low, tall, off, face] = PLACES[shape][shot];
  return [x, low, shape === 'wide' ? tall : Math.min(tall, (low - 52 / h) * 1.25), off, face];
}

/** How wide the receipt is on the screen. `long` is its height for each bit of width. A phone's first screen fills the room above the headline. */
export function paperWidth(shape: 'wide' | 'tall', shot: Shot, [, low, tall]: Place, long: number, w: number, h: number): number {
  if (shape === 'wide') return (tall * 0.98 * h) / 2;
  return shot === 'front' ? Math.min(w * 0.56, 420, (low * h - 68) / long) : Math.min(w * 0.78, tall * h * 0.6);
}

/** The one order only the proof found hangs alone: x, z and seed. It ends above the words under the room, however much it takes. */
export const STRAY: [number, number, number] = [-1.7, 1, 71.3];
export const strayShare = (share: number) => Math.min(0.88, share);
