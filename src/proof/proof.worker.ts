/** Draws the proof's maps off the page's own thread. */
import { play } from '../core/engine.ts';
import { judge } from '../core/promises.ts';
import type { Plan } from '../core/types.ts';
import { slice } from '../core/prove.ts';
import type { Ask } from './proof.ts';

let stores: Extract<Ask, { do: 'open' }> | null = null;
const maps = new Map<string, ReturnType<typeof slice>>();
const mapOf = (when: 'before' | 'after', a: string, b: string) => {
  const key = JSON.stringify([when, a, b]);
  const got = maps.get(key) ?? slice(stores![when], stores!.intent, a, b);
  maps.set(key, got);
  return got;
};
const story = (when: 'before' | 'after', plan: Plan) => {
  const store = stores![when], o = play(store, plan, true);
  return { steps: o.receipt.map((l) => ({ text: l.text, cash: l.cash })), refused: o.refused, paid: o.cash, lost: judge(store, stores!.intent, plan, 1)?.amount ?? 0 };
};
onmessage = ({ data }: MessageEvent<Ask>) => {
  try {
    if (data.do === 'open') { stores = data; return; }
    if (!stores) throw new Error('No store to prove anything about.');
    if (data.do === 'slice') { const { across, down, lost } = mapOf(data.when, data.a, data.b); return postMessage({ id: data.id, answer: { across, down, lost } }); }
    if (data.do === 'worst') { const plan = mapOf(data.when, data.a, data.b).planAt(data.x, data.y); return postMessage({ id: data.id, answer: plan && story(data.when, plan) }); }
    postMessage({ id: data.id, answer: story('after', data.plan) });
  } catch (e) {
    postMessage({ id: data.id, failed: e instanceof Error ? e.message : 'The map could not be drawn.' });
  }
};
