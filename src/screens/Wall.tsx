import { useEffect, useLayoutEffect, useRef, useState } from 'react';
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
      const k = still || !bad.size ? 1 : Math.min(1, (t - t0) / 600);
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
