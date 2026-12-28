/** The page's side of the room inside the search. Make one each time somebody walks in, and close it when they leave. */
import type { Intent, Store } from '../core/types.ts';
import type { Ending, InsideSource, Layer, PlanStory } from '../screens/inside-types.ts';
import type { GameOptions } from './game.ts';
import InsideWorker from './inside.worker.ts?worker&inline';

export type Ask = { id: number } & (
  | { do: 'open'; store: Store; intent: Intent; options: GameOptions }
  | { do: 'plan'; step: number; i: number }
  | { do: 'race' });
type Body<T> = T extends unknown ? Omit<T, 'id'> : never;

export function openInside(store: Store, intent: Intent, options: GameOptions): InsideSource {
  const waiting = new Map<number, { yes: (v: never) => void; no: (e: Error) => void; layer?: (l: Layer) => void }>();
  let next = 0;
  let worker: Worker | null = null;
  try { worker = new InsideWorker(); } catch { /* handled by ask */ }
  const failAll = () => { for (const w of waiting.values()) w.no(new Error('The search could not be played again.')); waiting.clear(); };
  if (worker) {
    worker.onmessage = ({ data }: MessageEvent<{ id: number; answer: never; layer?: Layer; failed?: string }>) => {
      const w = waiting.get(data.id);
      if (data.layer) return w?.layer?.(data.layer);
      waiting.delete(data.id);
      if (data.failed) w?.no(new Error(data.failed)); else w?.yes(data.answer);
    };
    worker.onerror = failAll;
  }
  const ask = <T>(body: Body<Ask>, layer?: (l: Layer) => void) => new Promise<T>((yes, no) => {
    if (!worker) return no(new Error('No workers here.'));
    const id = next++;
    waiting.set(id, { yes: yes as (v: never) => void, no, ...(layer ? { layer } : {}) });
    worker.postMessage({ id, ...body });
  });
  // One search however often it is opened. Whoever comes late gets the steps so far first.
  const layers: Layer[] = [];
  const listening = new Set<(l: Layer) => void>();
  let run: Promise<Ending> | null = null;
  return {
    open: (onLayer) => {
      layers.forEach(onLayer);
      listening.add(onLayer);
      return run ??= ask<Ending>({ do: 'open', store, intent, options }, (l) => { layers.push(l); listening.forEach((f) => f(l)); });
    },
    plan: (step, i) => ask<PlanStory | null>({ do: 'plan', step, i }),
    race: () => ask<{ loss: number; tried: number }>({ do: 'race' }),
    close: () => { worker?.terminate(); failAll(); },
  };
}
