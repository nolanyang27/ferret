/** The page's side of the proof's maps. Make one when somebody scrolls to them, and close it when they leave. */
import type { Intent, Plan, Store } from '../core/types.ts';
import type { GuaranteeSource } from '../screens/guarantee-types.ts';
import ProofWorker from './proof.worker.ts?worker&inline';

type When = 'before' | 'after';
export type Ask = { id: number } & (
  | { do: 'open'; before: Store; after: Store; intent: Intent }
  | { do: 'slice'; when: When; a: string; b: string }
  | { do: 'worst'; when: When; a: string; b: string; x: number; y: number }
  | { do: 'play'; plan: Plan });
type Body<T> = T extends unknown ? Omit<T, 'id'> : never;

export function openProof(before: Store, after: Store, intent: Intent, check?: GuaranteeSource['check']): GuaranteeSource {
  const waiting = new Map<number, { yes: (v: never) => void; no: (e: Error) => void }>();
  let next = 0;
  let worker: Worker | null = null;
  try { worker = new ProofWorker(); } catch { /* handled by ask */ }
  const failAll = () => { for (const w of waiting.values()) w.no(new Error('The map could not be drawn.')); waiting.clear(); };
  if (worker) {
    worker.onmessage = ({ data }: MessageEvent<{ id: number; answer: never; failed?: string }>) => {
      const w = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.failed) w?.no(new Error(data.failed)); else w?.yes(data.answer);
    };
    worker.onerror = failAll;
    worker.postMessage({ id: -1, do: 'open', before, after, intent } satisfies Ask);
  }
  const ask = <T>(body: Body<Ask>) => new Promise<T>((yes, no) => {
    if (!worker) return no(new Error('No workers here.'));
    const id = next++;
    waiting.set(id, { yes: yes as (v: never) => void, no });
    worker.postMessage({ id, ...body });
  });
  return {
    slice: (when, a, b) => ask({ do: 'slice', when, a, b }),
    worst: (when, a, b, x, y) => ask({ do: 'worst', when, a, b, x, y }),
    play: (plan) => ask({ do: 'play', plan }),
    ...(check ? { check } : {}),
    close: () => { worker?.terminate(); failAll(); },
  };
}
