/** The page's side of the wall. Make one for each run, with the same store, intent and remembered plans the run gets. */
import type { Guard, Intent, Plan, Store } from '../core/types.ts';
import type { Glance, OrderStory, Ring, Wall, WallSource } from '../screens/wall-types.ts';
import BoardWorker from './board.worker.ts?worker&inline';

export type Ask = { id: number } & (
  | { do: 'open'; store: Store; intent: Intent; seeds: Plan[] }
  | { do: 'ring'; guards: Guard[] }
  | { do: 'glances'; which: number[]; guards: Guard[] }
  | { do: 'order'; which: 'tried' | 'normal'; i: number; guards: Guard[] });
type Body<T> = T extends unknown ? Omit<T, 'id'> : never;

export function openWall(store: Store, intent: Intent, seeds: Plan[] = []): WallSource & { close: () => void } {
  const waiting = new Map<number, { yes: (v: never) => void; no: (e: Error) => void }>();
  let next = 0;
  // Some pages don't allow workers. Then there is no wall, and the screens show the store as before.
  let worker: Worker | null = null;
  try { worker = new BoardWorker(); } catch { /* handled by ask */ }
  const failAll = () => { for (const w of waiting.values()) w.no(new Error('The wall could not be drawn.')); waiting.clear(); };
  if (worker) {
    worker.onmessage = ({ data }: MessageEvent<{ id: number; answer: never; failed?: string }>) => {
      const w = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.failed) w?.no(new Error(data.failed)); else w?.yes(data.answer);
    };
    worker.onerror = failAll;
  }
  const ask = <T>(body: Body<Ask>) => new Promise<T>((yes, no) => {
    if (!worker) return no(new Error('No workers here.'));
    const id = next++;
    waiting.set(id, { yes: yes as (v: never) => void, no });
    worker.postMessage({ id, ...body });
  });
  const wall = ask<Wall>({ do: 'open', store, intent, seeds });
  // The screens carry on without the wall, so say why in the console.
  wall.catch((e: Error) => console.warn('No wall of orders:', e.message));
  const rung = new Map<string, Promise<Ring>>();
  return {
    open: () => wall,
    ring: (guards) => {
      const key = guards.map((g) => JSON.stringify(g)).sort().join();
      const r = rung.get(key) ?? ask<Ring>({ do: 'ring', guards });
      rung.set(key, r);
      return r;
    },
    order: (which, i, guards) => ask<OrderStory | null>({ do: 'order', which, i, guards }),
    glances: (which, guards) => ask<Glance[]>({ do: 'glances', which, guards }),
    close: () => { worker?.terminate(); failAll(); },
  };
}
