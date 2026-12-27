import type { Intent, RunEvent, Store } from '../core/types.ts';

/**
 * What the screen gets when a person presses Stop. The run itself is quicker than its show, and a server run
 * goes quiet once it is cut off, so neither can be left to say how this ended.
 */
export function stopped(events: RunEvent[], store: Store, intent: Intent): RunEvent[] {
  const started = events.find((e) => e.type === 'run.started');
  const progress = events.filter((e) => e.type === 'search.progress' && e.agent === 'shopper').at(-1);
  const tried = progress?.type === 'search.progress' ? progress.tried : 0;
  const end = {
    type: 'run.finished' as const, agent: 'person' as const, via: 'person' as const, round: 0, t: progress?.t ?? 0, seq: 0,
    report: {
      status: 'stopped' as const, storeBefore: store, storeAfter: store, intent, leaks: [], fixes: [], patch: null,
      worstBefore: 0, worstAfter: 0, plansTried: tried, log: [],
      normal: { orders: 0, same: 0, more: 0, less: 0, overLimit: 0, changed: [], sample: [] },
      model: { used: false, name: started?.type === 'run.started' ? started.model : null, calls: 0, note: started?.type === 'run.started' ? started.note : '' },
      ms: progress?.t ?? 0,
    },
  };
  return [started, progress, end].filter((e) => e !== undefined).map((e, seq) => ({ ...e, seq }));
}
