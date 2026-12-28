/** The page's side of the wall. Make one for each run, with the same store, intent and remembered plans the run gets. */
import type { Guard, Intent, Plan, Store } from '../core/types.ts';
import type { Glance, OrderStory, Ring, Wall, WallSource } from '../screens/wall-types.ts';
import BoardWorker from './board.worker.ts?worker';

export type Ask = { id: number } & (
  | { do: 'open'; store: Store; intent: Intent; seeds: Plan[] }
  | { do: 'ring'; guards: Guard[] }
  | { do: 'glances'; which: number[]; guards: Guard[] }
  | { do: 'order'; which: 'tried' | 'normal'; i: number; guards: Guard[] });
export type Told = { id: number } & ({ answer: unknown } | { failed: string });
type Body<T> = T extends unknown ? Omit<T, 'id'> : never;

export function openWall(store: Store, intent: Intent, seeds: Plan[] = []): WallSource & { close: () => void } {
  const waiting = new Map<number, { asked: Ask; yes: (v: never) => void; no: (e: Error) => void }>();
  let next = 0;
  let closed = false;
  let worker: Worker | null = null;
  let here: Promise<(ask: Ask) => Told> | null = null;
  const failAll = () => { for (const w of waiting.values()) w.no(new Error('The wall could not be drawn.')); waiting.clear(); };
  const hear = (told: Told) => {
    const w = waiting.get(told.id);
    waiting.delete(told.id);
    if ('failed' in told) w?.no(new Error(told.failed)); else w?.yes(told.answer as never);
  };
  // Some pages don't allow workers. The page then answers itself, after what is on screen has been drawn.
  const askHere = (asked: Ask) => void (here ??= import('./answers.ts').then((m) => m.answers()))
    .then((answer) => setTimeout(() => { if (!closed) hear(answer(asked)); }, 30), failAll);
  const withoutWorker = () => { worker?.terminate(); worker = null; for (const w of waiting.values()) askHere(w.asked); };
  try {
    worker = new BoardWorker();
    worker.onmessage = ({ data }: MessageEvent<Told>) => hear(data);
    worker.onerror = withoutWorker;
  } catch { /* askHere answers */ }
  const ask = <T>(body: Body<Ask>) => new Promise<T>((yes, no) => {
    const asked = { id: next++, ...body } as Ask;
    waiting.set(asked.id, { asked, yes: yes as (v: never) => void, no });
    if (worker) worker.postMessage(asked); else askHere(asked);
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
    close: () => { closed = true; worker?.terminate(); failAll(); },
  };
}
