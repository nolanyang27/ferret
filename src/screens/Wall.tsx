import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from './usePlayback';
import type { Wall } from './wall-types';

const n = (x: number) => x.toLocaleString('en-US');

/** Size of an element, kept up to date. */
export function useSize<T extends HTMLElement>(): [React.RefObject<T | null>, { w: number; h: number }] {
  const ref = useRef<T>(null);
  const [size, set] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => set((s) => (s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight }));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size];
}

export const rowName = (rules: string[] | null, most: number) => rules === null ? 'Other mixes' : rules.length === 0 ? 'No deal' : rules.length > 2 && rules.length === most ? `All ${rules.length} deals` : rules.join(' + ');

export interface Layout { pitch: number; x: Float32Array; y: Float32Array; rows: { top: number; height: number; size: number }[] }

/** Every row is as wide as the board, so its height says how many orders it holds. Inside a row the costliest orders hang to the right. */
export function arrange(wall: Wall, w: number, h: number, dpr: number): Layout {
  const count = wall.lost.length;
  const members = wall.rows.map((): number[] => []);
  for (let i = 0; i < count; i++) members[wall.row[i]!]?.push(i);
  const gap = h > 260 ? 7 : 5;
  // Room for a name: two short lines on a phone, one on a laptop.
  const least = w < 420 ? 25 : 15;
  const deep = (size: number, cols: number, pitch: number) => Math.max(Math.ceil(least / pitch), Math.ceil(size / cols));
  const fits = (pitch: number) => {
    const cols = Math.floor(w / pitch);
    return cols > 0 && members.reduce((sum, m) => sum + deep(m.length, cols, pitch) * pitch + gap, -gap) <= h;
  };
  let pitch = 1 / dpr;
  while (pitch < 14 && fits(pitch + 1 / dpr)) pitch += 1 / dpr;
  const cols = Math.max(1, Math.floor(w / pitch));
  const heights = members.map((m) => deep(m.length, cols, pitch) * pitch);
  const spare = Math.max(0, h - heights.reduce((a, b) => a + b, 0)) / Math.max(1, members.length - 1);
  const between = Math.min(spare, 16);
  const x = new Float32Array(count);
  const y = new Float32Array(count);
  let top = Math.round((h - heights.reduce((a, b) => a + b, 0) - between * (members.length - 1)) / 2 * dpr) / dpr;
  const rows = members.map((m, r) => {
    const deepest = Math.round(heights[r]! / pitch);
    m.sort((a, b) => wall.lost[a]! - wall.lost[b]! || a - b);
    m.forEach((i, k) => { x[i] = Math.floor(k / deepest) * pitch + pitch / 2; y[i] = top + (k % deepest) * pitch + pitch / 2; });
    const row = { top, height: heights[r]!, size: m.length };
    top = Math.round((top + heights[r]! + between) * dpr) / dpr;
    return row;
  });
  return { pitch, x, y, rows };
}

/** Drawn once and stamped 20,000 times. */
function stamp(size: number, dpr: number, color: string, glow: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  const box = Math.ceil((size + glow * 2) * dpr);
  c.width = c.height = box;
  const g = c.getContext('2d')!;
  if (glow) {
    const halo = g.createRadialGradient(box / 2, box / 2, 0, box / 2, box / 2, box / 2);
    halo.addColorStop(0, `${color}66`);
    halo.addColorStop(1, `${color}00`);
    g.fillStyle = halo;
    g.fillRect(0, 0, box, box);
  }
  g.fillStyle = color;
  if (size * dpr < 3) g.fillRect(glow * dpr, glow * dpr, size * dpr, size * dpr);
  else { g.beginPath(); g.arc(box / 2, box / 2, (size * dpr) / 2, 0, 7); g.fill(); }
  return c;
}

interface Props {
  wall: Wall;
  /** What each order takes with the rules hung right now. */
  now: Uint32Array;
  /** How many of the orders have been tried so far. */
  shown: number;
  night: boolean;
  picked?: number | null;
  onPick?: (i: number) => void;
}

const SWEEP = 700;
const FADE = 320;

/** The pegboard with one hole for each order. Red ones walk out with money. */
export function WallBoard({ wall, now, shown, night, picked, onPick }: Props) {
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  const canvas = useRef<HTMLCanvasElement>(null);
  const still = useReducedMotion();
  const dpr = Math.min(3, typeof devicePixelRatio === 'number' ? Math.max(1, Math.round(devicePixelRatio)) : 1);
  const at = useMemo(() => (w > 0 && h > 0 ? arrange(wall, w, h, dpr) : null), [wall, w, h, dpr]);
  const anim = useRef({ from: new Float32Array(0), level: new Float32Array(0), to: new Uint8Array(0), began: 0, shown: 0, movers: [] as number[] });
  const sheet = useRef<{ key: unknown[]; under: HTMLCanvasElement; u: CanvasRenderingContext2D; upTo: number } | null>(null);
  const reds = useMemo(() => {
    const per = wall.rows.map(() => 0);
    for (let i = 0; i < Math.min(shown, now.length); i++) if (now[i]) per[wall.row[i]!]!++;
    return per;
  }, [wall, now, shown]);
  const most = Math.max(0, ...wall.rows.map((r) => r?.length ?? 0));

  useEffect(() => {
    const a = anim.current;
    const count = now.length;
    if (a.level.length !== count) { a.level = Float32Array.from(now, (v) => (v ? 1 : 0)); a.shown = still ? shown : Math.min(shown, a.shown); }
    a.from = a.level.slice();
    a.to = Uint8Array.from(now, (v) => (v ? 1 : 0));
    a.movers = [];
    a.to.forEach((v, i) => { if (v !== a.from[i]) a.movers.push(i); });
    a.began = performance.now();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `shown` only matters on the first draw
  }, [now, still]);

  useEffect(() => {
    const c = canvas.current;
    const g = c?.getContext('2d');
    if (!c || !g || !at) return;
    c.width = w * dpr;
    c.height = h * dpr;
    const dot = Math.max(1, Math.round(at.pitch * 0.68 * dpr) / dpr);
    const css = getComputedStyle(c);
    const color = (name: string) => css.getPropertyValue(name).trim();
    const [hole, tried, red] = [color('--peg-hole'), color('--peg-tried'), color('--peg-loss')];
    const glow = night ? Math.max(1, at.pitch * 0.45) : 0;
    const stamps = { hole: stamp(dot, dpr, hole, 0), tried: stamp(dot, dpr, tried, 0), red: stamp(dot, dpr, red, glow), big: stamp(dot * 1.9, dpr, red, glow * 2) };
    const put = (on: CanvasRenderingContext2D, s: HTMLCanvasElement, i: number) => on.drawImage(s, Math.round(at.x[i]! * dpr - s.width / 2), Math.round(at.y[i]! * dpr - s.height / 2));
    const count = now.length;
    // Holes that have stopped changing are drawn once, on a sheet of their own, so a frame only draws what moves.
    const key = [at, now, night, dpr, still];
    if (!sheet.current || sheet.current.key.some((k, i) => k !== key[i])) {
      const under = document.createElement('canvas');
      under.width = c.width;
      under.height = c.height;
      const u = under.getContext('2d')!;
      for (let i = 0; i < count; i++) put(u, stamps.hole, i);
      sheet.current = { key, under, u, upTo: 0 };
    }
    const base = sheet.current;
    const moves = (i: number) => anim.current.from[i] !== anim.current.to[i];
    let id = 0;
    const draw = (t: number) => {
      const a = anim.current;
      const since = still ? Infinity : t - a.began;
      // The fill runs a little behind the numbers, so it reads as a stream and not as jumps.
      const behind = shown - a.shown;
      a.shown = still || behind < 1 ? shown : a.shown + Math.max(1, behind * 0.16);
      const upTo = Math.min(count, Math.floor(a.shown));
      let moving = upTo < Math.min(count, shown);
      const rest = moving ? Math.max(base.upTo, upTo - 260) : upTo;
      for (; base.upTo < rest; base.upTo++) if (!moves(base.upTo)) put(base.u, a.to[base.upTo] ? stamps.red : stamps.tried, base.upTo);
      g.globalAlpha = 1;
      g.clearRect(0, 0, c.width, c.height);
      g.drawImage(base.under, 0, 0);
      for (let i = rest; i < upTo; i++) if (!moves(i)) put(g, a.to[i] ? stamps.big : stamps.tried, i);
      for (const i of a.movers) {
        if (i >= upTo) continue;
        const k = Math.min(1, Math.max(0, (since - (at.x[i]! / w) * SWEEP) / FADE));
        const level = a.from[i]! + (a.to[i]! - a.from[i]!) * k;
        a.level[i] = level;
        if (level < 1) put(g, stamps.tried, i);
        if (level > 0) { g.globalAlpha = level; put(g, stamps.red, i); g.globalAlpha = 1; }
      }
      if (since < SWEEP + FADE) moving = true;
      if (picked != null && at.x[picked] !== undefined) {
        g.strokeStyle = night ? '#ffffff' : '#12332f';
        g.lineWidth = 2.5 * dpr;
        g.beginPath();
        g.arc(at.x[picked]! * dpr, at.y[picked]! * dpr, Math.max(8, at.pitch * 1.6) * dpr, 0, 7);
        g.stroke();
      }
      if (moving) id = requestAnimationFrame(draw);
    };
    draw(performance.now());
    return () => cancelAnimationFrame(id);
  }, [at, w, h, dpr, now, shown, night, picked, still]);

  const pick = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!at || !onPick) return;
    const box = e.currentTarget.getBoundingClientRect();
    const [px, py] = [e.clientX - box.left, e.clientY - box.top];
    let best = -1;
    let near = 18 ** 2;
    for (let i = 0; i < Math.min(shown, now.length); i++) {
      // A red one wins when a finger lands between two.
      const d = ((at.x[i]! - px) ** 2 + (at.y[i]! - py) ** 2) * (now[i] ? 0.5 : 1);
      if (d < near) { near = d; best = i; }
    }
    if (best >= 0) onPick(best);
  };

  const red = reds.reduce((a, b) => a + b, 0);
  return (
    <div className="wall">
      <ul className="wall-rows" aria-label="Orders by the deals they used">
        {wall.rows.map((r, i) => (
          <li key={i} style={at ? { top: at.rows[i]!.top, height: at.rows[i]!.height } : undefined} className={at && at.rows[i]!.height > (w < 420 && rowName(r, most).length > 13 ? 44 : 33) ? 'is-tall' : at && at.rows[i]!.height > 24 ? 'is-mid' : undefined}>
            <span title={r?.join(' + ')}>{rowName(r, most)}</span>{/* "None red" is only true once every order has been tried. */}
            {(reds[i]! > 0 || (shown >= wall.lost.length && reds.some((x) => x > 0))) && <small className={reds[i] ? 'is-red' : undefined}><span className="sr">, </span>{reds[i] ? `${n(reds[i]!)} red` : 'none red'}</small>}
          </li>
        ))}
      </ul>
      <div className="wall-board" ref={ref}>
        <canvas ref={canvas} onPointerDown={onPick ? pick : undefined} className={onPick ? 'can-pick' : undefined} role="img"
          aria-label={`${n(Math.min(shown, now.length))} orders tried. ${n(red)} of them walk out with money.`} />
      </div>
    </div>
  );
}

interface TagsProps { total: number; dearer: Uint16Array; night: boolean; waiting?: boolean }

/** Every normal order as one small price tag. White: costs the same. Red: would cost more. */
export function TagStrip({ total, dearer, night, waiting }: TagsProps) {
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  const canvas = useRef<HTMLCanvasElement>(null);
  const still = useReducedMotion();
  useEffect(() => {
    const c = canvas.current;
    const g = c?.getContext('2d');
    if (!c || !g || !w || !h || !total) return;
    const dpr = Math.min(3, Math.max(1, Math.round(devicePixelRatio)));
    c.width = w * dpr;
    c.height = h * dpr;
    let cell = 30;
    while (cell > 2 && Math.floor(w / (cell * 0.8)) * Math.floor(h / cell) < total) cell -= 0.25;
    const cw = cell * 0.8;
    const cols = Math.floor(w / cw);
    const css = getComputedStyle(c);
    const [white, red] = [css.getPropertyValue(waiting ? '--tag-waiting' : '--tag').trim(), css.getPropertyValue('--peg-loss').trim()];
    const bad = new Set(dearer);
    const t0 = performance.now();
    let id = 0;
    const draw = (t: number) => {
      const k = still ? 1 : Math.min(1, (t - t0) / 600);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const tag = (i: number, hurt: boolean) => {
        const x = (i % cols) * cw + cw / 2;
        const y = Math.floor(i / cols) * cell + cell / 2;
        const s = hurt ? 1 + 0.45 * k : 1;
        g.save();
        g.translate(x, y);
        if (hurt) g.rotate(-0.2 * k);
        g.fillStyle = hurt ? red : white;
        g.fillRect((-cw * 0.36) * s, (-cell * 0.38) * s, cw * 0.72 * s, cell * 0.76 * s);
        g.restore();
      };
      for (let i = 0; i < total; i++) if (!bad.has(i)) tag(i, false);
      for (const i of bad) tag(i, true);
      if (k < 1) id = requestAnimationFrame(draw);
    };
    draw(t0);
    return () => cancelAnimationFrame(id);
  }, [w, h, total, dearer, night, waiting, still]);
  return <div className="tag-strip" ref={ref}><canvas ref={canvas} role="img" aria-label={waiting ? `${n(total)} normal orders, not rung up yet.` : `${n(total)} normal orders. ${dearer.length ? `${n(dearer.length)} would cost more.` : 'All of them cost the same.'}`} /></div>;
}
