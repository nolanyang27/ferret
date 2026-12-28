import { useEffect, useState } from 'react';
import type { Guard, Leak } from './core-types';
import { slipOfOrder, type Slip } from './hall/slip';
import type { Wall, WallSource } from './wall-types';

/** The receipt a person asked to read, or on the first screen the order that takes the most. */
export function useSlip(source: WallSource | undefined, wall: Wall | null | undefined, store: string, guards: Guard[], example: boolean, scene: string) {
  const [got, set] = useState<{ from: WallSource; scene: string; i: number; slip: Slip }>();
  const show = async (i: number, own = guards) => {
    const order = await source?.order('tried', i, own).catch(() => null);
    if (order && source) set({ from: source, scene, i, slip: slipOfOrder(order, store, `${scene}-${i}`) });
  };
  useEffect(() => {
    if (!example || !wall) return;
    const worst = wall.lost.reduce((a, l, i) => (l > wall.lost[a]! ? i : a), 0);
    if (wall.lost[worst]) void show(worst, []);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `show` only reads what is listed here
  }, [source, wall, example]);
  const mine = got && got.from === source && got.scene === scene ? got : undefined;
  return { slip: mine?.slip ?? null, at: mine?.i ?? null, show, clear: () => set(undefined) };
}

/** The next red order after this one, far enough on to look different. */
export function nextRed(lost: Uint32Array, after: number): number | undefined {
  const reds: number[] = [];
  lost.forEach((l, i) => { if (l) reds.push(i); });
  return reds.find((i) => i > after + 700) ?? reds[0];
}

export const biggest = (leaks: Leak[]) => [...leaks].sort((a, b) => b.amount - a.amount)[0];
