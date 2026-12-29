import { useEffect, useMemo, useState } from 'react';
import type { Guard, RunEvent } from './core-types';
import { viewOf, type RunView } from './view';
import type { Ring, Wall, WallSource } from './wall-types';

/** The wall's orders. undefined while they are collected, null when there are none to show. */
export function useWall(source: WallSource | undefined): Wall | null | undefined {
  const [got, set] = useState<{ from: WallSource; wall: Wall | null }>();
  useEffect(() => {
    if (!source) return;
    let on = true;
    source.open().then((wall) => on && set({ from: source, wall: wall.lost.length ? wall : null }), () => on && set({ from: source, wall: null }));
    return () => { on = false; };
  }, [source]);
  return source ? (got?.from === source ? got.wall : undefined) : null;
}

/** All the orders rung up again with these rules. Keeps the last answer until the next one is in. */
export function useRing(source: WallSource | undefined, guards: Guard[]): { ring: Ring | null; busy: boolean } {
  const key = JSON.stringify(guards);
  const [got, set] = useState<{ from: WallSource; key: string; ring: Ring }>();
  useEffect(() => {
    if (!source) return;
    let on = true;
    source.ring(JSON.parse(key) as Guard[]).then((ring) => on && set({ from: source, key, ring }), () => {});
    return () => { on = false; };
  }, [source, key]);
  const mine = got && got.from === source ? got : undefined;
  return { ring: mine?.ring ?? null, busy: mine?.key !== key };
}

/** One rule the Fixer tried, with everything that was hanging at the time. */
export interface Move { id: string; guards: Guard[]; text: string[]; state: 'checking' | 'rejected' | 'passed' }

const unique = (guards: Guard[]) => [...new Map(guards.map((g) => [JSON.stringify(g), g])).values()];

export function movesOf(view: RunView): Move[] {
  let kept: Guard[] = [];
  return view.fixes.map((f) => {
    const guards = unique([...kept, ...f.fix.guards]);
    if (f.state === 'passed') kept = guards;
    return { id: f.fix.id, guards, text: f.fix.text, state: f.state };
  });
}

/** What each move did. Asked for as soon as the engine names a rule, so the wall is ready when the screen gets there. */
export function useMoveRings(source: WallSource | undefined, events: RunEvent[]): Map<string, Ring> {
  const all = useMemo(() => movesOf(viewOf(events)), [events]);
  const [rings, set] = useState(new Map<string, Ring>());
  const key = all.map((m) => `${m.id}${JSON.stringify(m.guards)}`).join();
  useEffect(() => {
    set(new Map());
    if (!source) return;
    let on = true;
    for (const m of all) source.ring(m.guards).then((r) => on && set((old) => new Map(old).set(m.id, r)), () => {});
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for `all`
  }, [source, key]);
  return rings;
}

const counted = new WeakMap<Uint32Array, number>();
/** How many orders lose money. A full count is kept, because the same orders are asked about on every step of a run. */
export const redIn = (lost: Uint32Array, upTo = lost.length) => {
  const known = upTo === lost.length ? counted.get(lost) : undefined;
  if (known !== undefined) return known;
  let n = 0; for (let i = 0; i < upTo; i++) if (lost[i]) n++;
  if (upTo === lost.length) counted.set(lost, n);
  return n;
};
